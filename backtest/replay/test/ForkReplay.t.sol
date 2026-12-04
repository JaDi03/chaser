// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test, Vm} from "forge-std/Test.sol";
import {IReactive} from "reactive-lib/interfaces/IReactive.sol";
import {IPayable} from "reactive-lib/interfaces/IPayable.sol";
import {ISystemContract} from "reactive-lib/interfaces/ISystemContract.sol";
import {IPoolManager} from "v4-core/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "v4-core/interfaces/callback/IUnlockCallback.sol";
import {PoolKey} from "v4-core/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "v4-core/types/PoolId.sol";
import {Currency} from "v4-core/types/Currency.sol";
import {IHooks} from "v4-core/interfaces/IHooks.sol";
import {BalanceDelta} from "v4-core/types/BalanceDelta.sol";
import {SwapParams, ModifyLiquidityParams} from "v4-core/types/PoolOperation.sol";
import {StateLibrary} from "v4-core/libraries/StateLibrary.sol";
import {IPositionManager} from "v4-periphery/interfaces/IPositionManager.sol";
import {IAllowanceTransfer} from "permit2/src/interfaces/IAllowanceTransfer.sol";
import {ERC20} from "solmate/src/tokens/ERC20.sol";
import {SafeTransferLib} from "solmate/src/utils/SafeTransferLib.sol";
import {ChaserFactory} from "chaser/src/ChaserFactory.sol";
import {ChaserVault} from "chaser/src/ChaserVault.sol";
import {ChaserReactive} from "chaser/src/ChaserReactive.sol";
import {MockSystem} from "chaser/test/mocks/MockSystem.sol";

/// @notice Moves a real pool through its recorded history. It has no storage, so its code can stand in at another
/// provider's address for one liquidity change and leave that address's storage untouched.
contract Hand is IUnlockCallback {
    using SafeTransferLib for ERC20;
    using StateLibrary for IPoolManager;
    using PoolIdLibrary for PoolKey;

    IPoolManager internal immutable PM;

    constructor(IPoolManager pm) {
        PM = pm;
    }

    function swapTo(PoolKey calldata key, uint160 target) external {
        PM.unlock(abi.encode(uint8(1), key, target, int24(0), int24(0), int256(0), bytes32(0)));
    }

    function modify(PoolKey calldata key, int24 tl, int24 tu, int256 delta, bytes32 salt) external {
        PM.unlock(abi.encode(uint8(2), key, uint160(0), tl, tu, delta, salt));
    }

    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        require(msg.sender == address(PM), "only pool manager");
        (uint8 kind, PoolKey memory key, uint160 target, int24 tl, int24 tu, int256 delta, bytes32 salt) =
            abi.decode(data, (uint8, PoolKey, uint160, int24, int24, int256, bytes32));
        BalanceDelta d;
        if (kind == 1) {
            (uint160 sp,,,) = PM.getSlot0(key.toId());
            // exact input, stopped by the price limit at the recorded price
            d = PM.swap(
                key,
                SwapParams({zeroForOne: target < sp, amountSpecified: -int256(1e36), sqrtPriceLimitX96: target}),
                ""
            );
        } else {
            (d,) = PM.modifyLiquidity(
                key, ModifyLiquidityParams({tickLower: tl, tickUpper: tu, liquidityDelta: delta, salt: salt}), ""
            );
        }
        _settle(key.currency0, d.amount0());
        _settle(key.currency1, d.amount1());
        return "";
    }

    function _settle(Currency c, int128 a) internal {
        if (a < 0) {
            PM.sync(c);
            ERC20(Currency.unwrap(c)).safeTransfer(address(PM), uint256(uint128(-a)));
            PM.settle();
        } else if (a > 0) {
            PM.take(c, address(this), uint256(uint128(a)));
        }
    }
}

/// @notice Replays one window of a real pool on a mainnet fork with the real Chaser contracts: every recorded swap moves
/// the pool to its recorded price, every other provider's liquidity change is made again with the same owner, ticks
/// and salt, and the pool's logs go to the real reactive contract, whose callbacks go to the real vault. A second vault,
/// paused, is the same position left alone. Configuration comes from the environment (see run-fork.ps1).
contract ForkReplay is Test {
    using StateLibrary for IPoolManager;
    using PoolIdLibrary for PoolKey;
    using SafeTransferLib for ERC20;

    address internal constant SYSTEM = 0x8888888888888888888888888888888888888888;
    uint256 internal constant SWAP_TOPIC =
        uint256(keccak256("Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)"));
    uint256 internal constant CONFIRM = 60;
    uint256 internal constant COOLDOWN = 60;
    int24 internal constant MAX_DEVIATION = 240;
    uint256 internal constant PROGRESS_EVERY = 5_000;
    uint256 internal constant REC = 96;

    IPoolManager internal pm;
    IPositionManager internal posm;
    address internal proxy;
    PoolKey internal key;
    PoolId internal poolId;
    ChaserReactive internal rc;
    ChaserFactory internal factory;
    MockSystem internal system;
    Hand internal hand;
    bytes internal handCode;
    ChaserVault internal chaser;
    ChaserVault internal control;

    string internal progress;
    uint256 internal moves;
    uint256 internal swapsDone;
    uint256 internal priceMisses;
    uint256 internal liqMisses;
    uint256 internal liqFailures;
    uint256 internal maxLiqDiffPpm;
    uint256 internal callbacksSeen;

    function test_forkReplay() public {
        string memory cfg = vm.readFile("../../config/networks/unichain.json");
        pm = IPoolManager(vm.parseJsonAddress(cfg, ".uniswap.poolManager"));
        posm = IPositionManager(vm.parseJsonAddress(cfg, ".uniswap.positionManager"));
        address permit2 = vm.parseJsonAddress(cfg, ".uniswap.permit2");
        proxy = vm.parseJsonAddress(cfg, ".reactive.callbackProxy");

        string memory name = string.concat(vm.envString("REPLAY_WINDOW"), "-", vm.envString("REPLAY_POOL"));
        string memory manifest = vm.readFile(string.concat("data/fork-", name, ".json"));
        uint256 forkBlock = vm.parseJsonUint(manifest, ".fromBlock");
        uint256 chunks = vm.parseJsonUint(manifest, ".chunks");
        uint256 maxSteps = vm.envOr("REPLAY_MAX_STEPS", type(uint256).max);
        int24 width = int24(vm.envInt("REPLAY_WIDTH"));
        progress = string.concat("fork/", name, "-w", vm.toString(width), "-", vm.envString("REPLAY_RUN"), ".log");

        vm.createSelectFork(vm.envString("REPLAY_RPC"), forkBlock);
        key = PoolKey({
            currency0: Currency.wrap(vm.envAddress("REPLAY_CURRENCY0")),
            currency1: Currency.wrap(vm.envAddress("REPLAY_CURRENCY1")),
            fee: uint24(vm.envUint("REPLAY_FEE")),
            tickSpacing: int24(vm.envInt("REPLAY_SPACING")),
            hooks: IHooks(address(0))
        });
        poolId = key.toId();
        require(PoolId.unwrap(poolId) == vm.envBytes32("REPLAY_POOL_ID"), "pool key does not match the pool id");

        _deploy(IAllowanceTransfer(permit2), width);
        (uint160 sqrtStart,,,) = pm.getSlot0(poolId);
        (uint256 in0, uint256 in1) = _openVaults(sqrtStart);
        vm.writeLine(progress, string.concat("start block ", vm.toString(forkBlock), " width ", vm.toString(width)));

        _forkBlock = forkBlock;
        _lastTs = block.timestamp;
        _startMs = vm.unixTime();
        for (uint256 c; c < chunks && _step < maxSteps; c++) {
            _chunk(string.concat("data/fork-", name, "-", vm.toString(c), ".hex"), maxSteps);
        }

        _progress(_step, block.number, _startMs);
        _finish(in0, in1, name, width);
    }

    uint256 internal _forkBlock;
    uint256 internal _lastTs;
    uint256 internal _startMs;
    uint256 internal _step;

    function _chunk(string memory file, uint256 maxSteps) internal {
        uint256 fmpChunk = _fmp();
        bytes memory data = vm.parseBytes(string.concat("0x", vm.readFile(file)));
        uint256 n = data.length / REC;
        for (uint256 i; i < n && _step < maxSteps; i++) {
            uint256 fmp = _fmp();
            uint256 blk = _apply(data, i);
            _step++;
            if (_step % PROGRESS_EVERY == 0) _progress(_step, blk, _startMs);
            _setFmp(fmp);
        }
        _setFmp(fmpChunk);
    }

    function _apply(bytes memory data, uint256 i) internal returns (uint256 blk) {
        (uint8 kind, uint256 b, uint256 ts, address a, int24 tl, int24 tu, uint256 amt, bytes32 salt) = _record(data, i);
        blk = b;
        if (b <= _forkBlock) return blk;
        if (ts < _lastTs) ts = _lastTs;
        _lastTs = ts;
        vm.roll(b);
        vm.warp(ts);
        if (kind == 1) _swap(uint160(uint256(uint160(a))), uint128(amt));
        else _liquidity(a, tl, tu, int256(int128(uint128(amt))), salt);
    }

    // ---- setup ----

    function _deploy(IAllowanceTransfer permit2, int24 width) internal {
        vm.etch(SYSTEM, address(new MockSystem()).code);
        system = MockSystem(payable(SYSTEM));
        rc = new ChaserReactive(block.chainid, address(pm), PoolId.unwrap(poolId), 1_000_000, 300, CONFIRM, 10);
        ChaserFactory.PoolConfig[] memory pools = new ChaserFactory.PoolConfig[](1);
        pools[0] = ChaserFactory.PoolConfig({
            key: key,
            reactive: address(rc),
            widthTicks: width,
            maxDeviationTicks: MAX_DEVIATION,
            cooldownSeconds: COOLDOWN,
            maxVaults: 10,
            reserveWei: 0,
            minLiquidity: 1
        });
        factory = new ChaserFactory(IPayable(payable(proxy)), posm, permit2, pools);
        rc.setFactory(address(factory));
        hand = new Hand(pm);
        handCode = address(hand).code;
        vm.recordLogs();
    }

    /// Two equal deposits of about 10,000 USD each, half in each token at the start price (token0 is the USD stablecoin).
    function _openVaults(uint160 sqrtStart) internal returns (uint256 in0, uint256 in1) {
        uint256 usd0 = 5_000 * 10 ** ERC20(Currency.unwrap(key.currency0)).decimals();
        uint256 amt1 = _mulDiv(_mulDiv(usd0, sqrtStart, 1 << 96), sqrtStart, 1 << 96);
        // one stock for the deposits and for every swap and liquidity change of the replay
        deal(Currency.unwrap(key.currency0), address(this), 1e36);
        deal(Currency.unwrap(key.currency1), address(this), 1e51);
        (, int24 tick,,) = pm.getSlot0(poolId);
        uint256 b0 = ERC20(Currency.unwrap(key.currency0)).balanceOf(address(this));
        uint256 b1 = ERC20(Currency.unwrap(key.currency1)).balanceOf(address(this));
        chaser = _create(usd0, amt1, tick);
        uint256 m0 = b0 - ERC20(Currency.unwrap(key.currency0)).balanceOf(address(this));
        uint256 m1 = b1 - ERC20(Currency.unwrap(key.currency1)).balanceOf(address(this));
        control = _create(usd0, amt1, tick);
        in0 = b0 - ERC20(Currency.unwrap(key.currency0)).balanceOf(address(this)) - m0;
        in1 = b1 - ERC20(Currency.unwrap(key.currency1)).balanceOf(address(this)) - m1;
        require(in0 == m0 && in1 == m1, "the two vaults did not take the same deposit");
        control.setPaused(true);
        _lastLower = chaser.tickLower();
        _forward();
    }

    function _create(uint256 a0, uint256 a1, int24 tick) internal returns (ChaserVault v) {
        ERC20(Currency.unwrap(key.currency0)).approve(address(factory), a0);
        ERC20(Currency.unwrap(key.currency1)).approve(address(factory), a1);
        v = ChaserVault(payable(factory.create(poolId, uint128(a0), uint128(a1), tick, 0)));
        _forward();
    }

    // ---- replay ----

    function _swap(uint160 target, uint128 recordedLiquidity) internal {
        (uint160 sp,,,) = pm.getSlot0(poolId);
        if (sp != target) {
            _fund(address(hand));
            hand.swapTo(key, target);
        }
        (uint160 after_,,,) = pm.getSlot0(poolId);
        if (after_ != target) priceMisses++;
        swapsDone++;
        _forward();
        _checkLiquidity(recordedLiquidity);
    }

    function _liquidity(address sender, int24 tl, int24 tu, int256 delta, bytes32 salt) internal {
        bytes memory original = sender.code;
        vm.etch(sender, handCode);
        _fund(sender);
        try Hand(sender).modify(key, tl, tu, delta, salt) {}
        catch {
            liqFailures++;
        }
        vm.etch(sender, original);
        vm.getRecordedLogs();
    }

    /// Sends the pool's swaps and the factory's events to the reactive contract, then runs the callbacks it asked for.
    function _forward() internal {
        for (uint256 round; round < 4; round++) {
            Vm.Log[] memory logs = vm.getRecordedLogs();
            uint256 before = system.callbackCount();
            for (uint256 i; i < logs.length; i++) {
                Vm.Log memory l = logs[i];
                bool fromPool = l.emitter == address(pm) && l.topics.length > 1 && uint256(l.topics[0]) == SWAP_TOPIC
                    && l.topics[1] == PoolId.unwrap(poolId);
                if (!fromPool && l.emitter != address(factory)) continue;
                IReactive.LogRecord memory r;
                r.chainId = block.chainid;
                r.contractAddress = l.emitter;
                r.topic0 = uint256(l.topics[0]);
                if (l.topics.length > 1) r.topic1 = uint256(l.topics[1]);
                if (l.topics.length > 2) r.topic2 = uint256(l.topics[2]);
                if (l.topics.length > 3) r.topic3 = uint256(l.topics[3]);
                r.data = l.data;
                r.blockNumber = block.number;
                vm.prank(SYSTEM);
                rc.react(r);
            }
            uint256 asked = system.callbackCount() - before;
            if (asked == 0) return;
            // the mock keeps the last request; with one managed vault there is at most one per reaction
            ISystemContract.CallbackConfiguration_V_1_0 memory cb = system.lastCallback();
            (, int24 observed) = abi.decode(_slice(cb.payload, 4), (address, int24));
            vm.prank(proxy);
            ChaserVault(payable(cb.recipient)).rebalance(address(rc), observed);
            callbacksSeen++;
            if (cb.recipient == address(chaser) && chaser.tickLower() != _lastLower) {
                moves++;
                _lastLower = chaser.tickLower();
                vm.writeLine(
                    progress,
                    string.concat(
                        "move ",
                        vm.toString(moves),
                        " block ",
                        vm.toString(block.number),
                        " tick ",
                        vm.toString(int256(observed)),
                        " range ",
                        vm.toString(int256(chaser.tickLower())),
                        "..",
                        vm.toString(int256(chaser.tickUpper()))
                    )
                );
            }
        }
    }

    int24 internal _lastLower;

    function _checkLiquidity(uint128 recorded) internal {
        (, int24 tick,,) = pm.getSlot0(poolId);
        uint256 ours = _inRange(chaser, tick) + _inRange(control, tick);
        uint256 live = pm.getLiquidity(poolId);
        uint256 others = live > ours ? live - ours : 0;
        if (others == recorded) return;
        liqMisses++;
        uint256 diff = others > recorded ? others - recorded : recorded - others;
        uint256 ppm = recorded == 0 ? 1e6 : diff * 1e6 / recorded;
        if (ppm > maxLiqDiffPpm) maxLiqDiffPpm = ppm;
        // stop early instead of running for hours on a pool that no longer looks like the real one
        if (swapsDone >= 2_000 && liqMisses * 20 > swapsDone && ppm > 10_000) {
            _progress(0, block.number, 0);
            revert("liquidity no longer matches the recorded pool");
        }
    }

    function _inRange(ChaserVault v, int24 tick) internal view returns (uint256) {
        uint256 id = v.tokenId();
        if (id == 0 || tick < v.tickLower() || tick >= v.tickUpper()) return 0;
        return posm.getPositionLiquidity(id);
    }

    /// Tops up from this contract's own stock with plain transfers: `deal` records every storage access while it
    /// searches for the balance slot, and that record grows for the whole run.
    function _fund(address who) internal {
        address t0 = Currency.unwrap(key.currency0);
        address t1 = Currency.unwrap(key.currency1);
        if (ERC20(t0).balanceOf(who) < 1e30) ERC20(t0).safeTransfer(who, 1e31);
        if (ERC20(t1).balanceOf(who) < 1e45) ERC20(t1).safeTransfer(who, 1e46);
    }

    // ---- results ----

    function _finish(uint256 in0, uint256 in1, string memory name, int24 width) internal {
        (uint160 sqrtEnd,,,) = pm.getSlot0(poolId);
        address a = makeAddr("chaser-owner-out");
        address b = makeAddr("control-owner-out");
        chaser.withdraw(a);
        control.withdraw(b);
        string memory j = string.concat(
            '{"window":"',
            name,
            '","width":',
            vm.toString(int256(width)),
            ',"deposit0":"',
            vm.toString(in0),
            '","deposit1":"',
            vm.toString(in1),
            '","chaser0":"',
            vm.toString(ERC20(Currency.unwrap(key.currency0)).balanceOf(a)),
            '","chaser1":"',
            vm.toString(ERC20(Currency.unwrap(key.currency1)).balanceOf(a)),
            '","control0":"',
            vm.toString(ERC20(Currency.unwrap(key.currency0)).balanceOf(b)),
            '","control1":"',
            vm.toString(ERC20(Currency.unwrap(key.currency1)).balanceOf(b))
        );
        j = string.concat(
            j,
            '","sqrtEnd":"',
            vm.toString(uint256(sqrtEnd)),
            '","moves":',
            vm.toString(moves),
            ',"swaps":',
            vm.toString(swapsDone),
            ',"priceMisses":',
            vm.toString(priceMisses),
            ',"liquidityMisses":',
            vm.toString(liqMisses),
            ',"maxLiquidityDiffPpm":',
            vm.toString(maxLiqDiffPpm),
            ',"liquidityFailures":',
            vm.toString(liqFailures),
            "}"
        );
        vm.writeLine(
            string.concat("fork/", name, "-w", vm.toString(width), "-", vm.envString("REPLAY_RUN"), ".json"), j
        );
    }

    function _progress(uint256 step, uint256 blk, uint256 startMs) internal {
        uint256 secs = startMs == 0 ? 0 : (vm.unixTime() - startMs) / 1000;
        vm.writeLine(
            progress,
            string.concat(
                "step ",
                vm.toString(step),
                " block ",
                vm.toString(blk),
                " secs ",
                vm.toString(secs),
                " moves ",
                vm.toString(moves),
                " priceMisses ",
                vm.toString(priceMisses),
                " liqMisses ",
                vm.toString(liqMisses),
                " maxLiqDiffPpm ",
                vm.toString(maxLiqDiffPpm),
                " liqFailures ",
                vm.toString(liqFailures)
            )
        );
    }

    // ---- decoding ----

    /// Record layout: type 1, block 4, timestamp 4, price or sender 20, tickLower 3, tickUpper 3, amount 16, salt 32.
    function _record(bytes memory d, uint256 i)
        internal
        pure
        returns (uint8 kind, uint256 blk, uint256 ts, address a, int24 tl, int24 tu, uint256 amt, bytes32 salt)
    {
        uint256 w0;
        uint256 w1;
        uint256 p;
        assembly {
            p := add(add(d, 32), mul(i, 96))
            w0 := mload(p)
            w1 := mload(add(p, 32))
            salt := mload(add(p, 51))
            kind := byte(0, w0)
            blk := and(shr(216, w0), 0xffffffff)
            ts := and(shr(184, w0), 0xffffffff)
            a := and(shr(24, w0), 0xffffffffffffffffffffffffffffffffffffffff)
            tl := signextend(2, and(w0, 0xffffff))
            tu := signextend(2, and(shr(232, w1), 0xffffff))
            amt := and(shr(104, w1), 0xffffffffffffffffffffffffffffffff)
        }
    }

    function _slice(bytes memory b, uint256 from) internal pure returns (bytes memory out) {
        out = new bytes(b.length - from);
        for (uint256 i; i < out.length; i++) {
            out[i] = b[from + i];
        }
    }

    function _mulDiv(uint256 a, uint256 b, uint256 den) internal pure returns (uint256) {
        return a * b / den;
    }

    function _fmp() internal pure returns (uint256 p) {
        assembly {
            p := mload(0x40)
        }
    }

    function _setFmp(uint256 p) internal pure {
        assembly {
            mstore(0x40, p)
        }
    }
}
