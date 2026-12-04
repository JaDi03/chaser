// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {Test, console} from "forge-std/Test.sol";
import {IReactive} from "reactive-lib/interfaces/IReactive.sol";
import {ChaserReactive} from "chaser/src/ChaserReactive.sol";
import {MockSystem} from "chaser/test/mocks/MockSystem.sol";

/// @notice Feeds the real swaps of one pool through the deployed Reactive contract and records when it asks for a move.
/// The vault side is the placement rule of `ChaserVault.rebalance`, applied at the tick of the request.
/// Configuration comes from the environment: REPLAY_NAME, REPLAY_CONFIRM, REPLAY_SPACING, REPLAY_WIDTH.
contract Replay is Test {
    address internal constant SYSTEM = 0x8888888888888888888888888888888888888888;
    uint256 internal constant CHAIN = 130;
    address internal constant POOL_MANAGER = address(0xA11CE);
    bytes32 internal constant POOL_ID = bytes32(uint256(0x1234));

    address internal factory = makeAddr("factory");
    address internal vault = makeAddr("vault");

    function test_replay() public {
        string memory name = vm.envString("REPLAY_NAME");
        uint256 confirm = vm.envUint("REPLAY_CONFIRM");
        int24 spacing = int24(vm.envInt("REPLAY_SPACING"));
        int24 width = int24(vm.envInt("REPLAY_WIDTH"));

        bytes memory data = vm.parseBytes(string.concat("0x", vm.readFile(string.concat("data/", name, ".hex"))));
        uint256 n = data.length / 7;

        vm.etch(SYSTEM, address(new MockSystem()).code);
        MockSystem system = MockSystem(payable(SYSTEM));
        ChaserReactive rc = new ChaserReactive(CHAIN, POOL_MANAGER, POOL_ID, 1_000_000, 300, confirm, 10);
        rc.setFactory(factory);

        (uint256 ts0, int24 tick0) = _at(data, 0);
        vm.warp(ts0);
        int24 lower = _floor(tick0 - width / 2, spacing);
        int24 upper = lower + width;
        _react(rc, _created(lower, upper));

        string memory out = "idx,ts,tick,direction,lower,upper\n";
        uint256 moves;
        uint256 lastTs = ts0;
        uint256 calls = system.callbackCount();
        for (uint256 i = 1; i < n; i++) {
            (uint256 ts, int24 tick) = _at(data, i);
            if (ts < lastTs) ts = lastTs;
            lastTs = ts;
            vm.warp(ts);
            _react(rc, _swap(tick));
            uint256 now_ = system.callbackCount();
            if (now_ == calls) continue;
            calls = now_;

            // the vault places the tokens it holds next to the price, one width wide
            bool up = int256(tick) >= int256(upper) + int256(width);
            if (up) {
                upper = _floor(tick, spacing);
                lower = upper - width;
            } else {
                lower = _floor(tick, spacing) + spacing;
                upper = lower + width;
            }
            _react(rc, _moved(lower, upper));
            moves++;
            out = string.concat(
                out,
                vm.toString(i),
                ",",
                vm.toString(ts),
                ",",
                vm.toString(int256(tick)),
                up ? ",up," : ",down,",
                vm.toString(int256(lower)),
                ",",
                vm.toString(int256(upper)),
                "\n"
            );
        }
        vm.writeFile(string.concat("moves/", name, "-c", vm.toString(confirm), ".csv"), out);
        console.log("%s confirm %s swaps %s", name, confirm, n);
        console.log("moves", moves);
    }

    function _at(bytes memory d, uint256 i) internal pure returns (uint256 ts, int24 tick) {
        uint256 o = i * 7;
        ts = (uint256(uint8(d[o])) << 24) | (uint256(uint8(d[o + 1])) << 16) | (uint256(uint8(d[o + 2])) << 8)
            | uint256(uint8(d[o + 3]));
        uint256 raw = (uint256(uint8(d[o + 4])) << 16) | (uint256(uint8(d[o + 5])) << 8) | uint256(uint8(d[o + 6]));
        int256 s = raw >= 0x800000 ? int256(raw) - int256(0x1000000) : int256(raw);
        // forge-lint: disable-next-line(unsafe-typecast)
        tick = int24(s);
    }

    function _floor(int24 tick, int24 spacing) internal pure returns (int24) {
        int24 q = tick / spacing;
        if (tick < 0 && tick % spacing != 0) q--;
        return q * spacing;
    }

    function _react(ChaserReactive target, IReactive.LogRecord memory log_) internal {
        vm.prank(SYSTEM);
        target.react(log_);
    }

    function _swap(int24 tick) internal pure returns (IReactive.LogRecord memory log_) {
        log_.chainId = CHAIN;
        log_.contractAddress = POOL_MANAGER;
        log_.topic0 = uint256(keccak256("Swap(bytes32,address,int128,int128,uint160,uint128,int24,uint24)"));
        log_.topic1 = uint256(POOL_ID);
        log_.data = abi.encode(int128(-1), int128(1), uint160(1), uint128(1), tick, uint24(500));
    }

    function _created(int24 lower, int24 upper) internal view returns (IReactive.LogRecord memory log_) {
        log_.chainId = CHAIN;
        log_.contractAddress = factory;
        log_.topic0 = uint256(keccak256("VaultCreated(bytes32,address,address,int24,int24)"));
        log_.topic1 = uint256(POOL_ID);
        log_.topic2 = uint256(uint160(vault));
        log_.topic3 = uint256(uint160(address(this)));
        log_.data = abi.encode(lower, upper);
    }

    function _moved(int24 lower, int24 upper) internal view returns (IReactive.LogRecord memory log_) {
        log_.chainId = CHAIN;
        log_.contractAddress = factory;
        log_.topic0 = uint256(keccak256("VaultMoved(bytes32,address,int24,int24)"));
        log_.topic1 = uint256(POOL_ID);
        log_.topic2 = uint256(uint160(vault));
        log_.data = abi.encode(lower, upper);
    }
}
