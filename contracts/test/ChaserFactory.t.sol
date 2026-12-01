// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

import {IPayable} from "reactive-lib/interfaces/IPayable.sol";
import {IERC721} from "forge-std/interfaces/IERC721.sol";
import {IAllowanceTransfer} from "permit2/src/interfaces/IAllowanceTransfer.sol";
import {LiquidityAmounts} from "v4-periphery/libraries/LiquidityAmounts.sol";
import {IHooks} from "v4-core/interfaces/IHooks.sol";
import {IPoolManager} from "v4-core/interfaces/IPoolManager.sol";
import {StateLibrary} from "v4-core/libraries/StateLibrary.sol";
import {TickMath} from "v4-core/libraries/TickMath.sol";
import {PoolKey} from "v4-core/types/PoolKey.sol";
import {PoolId, PoolIdLibrary} from "v4-core/types/PoolId.sol";
import {ChaserFactory, ICallbackReserve} from "../src/ChaserFactory.sol";
import {ChaserVault} from "../src/ChaserVault.sol";
import {ForkBase} from "./utils/ForkBase.sol";

contract ChaserFactoryForkTest is ForkBase {
    using PoolIdLibrary for PoolKey;
    using StateLibrary for IPoolManager;

    function setUp() public {
        _setUpFork();
    }

    function test_createOpensACenteredRangeForTheCaller() public {
        token0.mint(owner, 10e18);
        token1.mint(owner, 10e18);
        vm.deal(owner, RESERVE);
        vm.startPrank(owner);
        token0.approve(address(factory), 10e18);
        token1.approve(address(factory), 10e18);
        assertEq(_tick(), 0);
        vm.expectEmit(true, false, true, true, address(factory));
        emit ChaserFactory.VaultCreated(poolId, address(0), owner, LOWER, UPPER);
        ChaserVault v = ChaserVault(payable(factory.create{value: RESERVE}(poolId, 10e18, 10e18, 0, SPACING)));
        vm.stopPrank();

        assertEq(v.owner(), owner);
        assertEq(v.tickLower(), LOWER);
        assertEq(v.tickUpper(), UPPER);
        assertEq(IERC721(address(posm)).ownerOf(v.tokenId()), address(v));
        assertTrue(factory.isVault(address(v)));
        assertEq(PoolId.unwrap(factory.vaultPool(address(v))), PoolId.unwrap(poolId));
        assertEq(factory.activeVaults(poolId), 1);
        assertEq(_reserveOf(address(v)), RESERVE);
        // nothing stays in the factory
        assertEq(token0.balanceOf(address(factory)), 0);
        assertEq(token1.balanceOf(address(factory)), 0);
        assertEq(address(factory).balance, 0);
    }

    function test_createRefundsWhatThePositionDoesNotUse() public {
        // at a centered price the position takes about the same of each token
        ChaserVault v = _create(owner, 10e18, 30e18);
        assertGt(token1.balanceOf(owner), 19e18);
        assertEq(token0.balanceOf(address(v)), 0);
        assertEq(token1.balanceOf(address(v)), 0);
    }

    function test_rangeFollowsTheCurrentPrice() public {
        _moveTo(1337);
        int24 tick = _tick();
        ChaserVault v = _create(owner, 10e18, 10e18);
        int24 floored = (tick / SPACING) * SPACING;
        assertEq(v.tickLower(), floored - WIDTH / 2);
        assertEq(v.tickUpper(), floored + WIDTH / 2);
    }

    function test_unknownPoolIsRefused() public {
        PoolId other = PoolId.wrap(bytes32(uint256(1)));
        vm.expectRevert(ChaserFactory.PoolNotAllowed.selector);
        factory.create{value: RESERVE}(other, 1e18, 1e18, 0, SPACING);
    }

    // a price pushed just before the deposit cannot set the range
    function test_movedPriceIsRefused() public {
        int24 seen = _tick();
        _moveTo(seen + 600);
        token0.mint(owner, 10e18);
        token1.mint(owner, 10e18);
        vm.deal(owner, RESERVE);
        vm.startPrank(owner);
        token0.approve(address(factory), 10e18);
        token1.approve(address(factory), 10e18);
        int24 pushed = _tick();
        vm.expectRevert(abi.encodeWithSelector(ChaserFactory.PriceMoved.selector, pushed, seen));
        factory.create{value: RESERVE}(poolId, 10e18, 10e18, seen, SPACING);
        int24 now_ = _tick();
        vm.expectRevert(abi.encodeWithSelector(ChaserFactory.PriceMoved.selector, now_, now_));
        factory.create{value: RESERVE}(poolId, 10e18, 10e18, now_, -1);
        vm.stopPrank();
    }

    // F3: the reserve is the exact amount of the config; more or less is refused, so nothing extra stays at the proxy
    function test_reserveMustBeExact() public {
        int24 tick = _tick();
        vm.expectRevert(ChaserFactory.WrongReserve.selector);
        factory.create{value: RESERVE - 1}(poolId, 10e18, 10e18, tick, SPACING);
        vm.expectRevert(ChaserFactory.WrongReserve.selector);
        factory.create{value: RESERVE + 1}(poolId, 10e18, 10e18, tick, SPACING);
    }

    function test_dustDepositIsRefused() public {
        token0.mint(owner, 1e9);
        token1.mint(owner, 1e9);
        vm.deal(owner, RESERVE);
        vm.startPrank(owner);
        token0.approve(address(factory), 1e9);
        token1.approve(address(factory), 1e9);
        int24 tick = _tick();
        vm.expectRevert(ChaserFactory.DepositTooSmall.selector);
        factory.create{value: RESERVE}(poolId, 1e9, 1e9, tick, SPACING);
        vm.stopPrank();
    }

    function test_capRefusesMoreVaultsUntilOneCloses() public {
        ChaserVault first = _create(makeAddr("u1"), 10e18, 10e18);
        _create(makeAddr("u2"), 10e18, 10e18);
        _create(makeAddr("u3"), 10e18, 10e18);
        int24 tick = _tick();
        vm.expectRevert(ChaserFactory.PoolFull.selector);
        factory.create{value: RESERVE}(poolId, 10e18, 10e18, tick, SPACING);

        vm.prank(makeAddr("u1"));
        first.withdraw(makeAddr("u1"));
        assertEq(factory.activeVaults(poolId), 2);
        _create(makeAddr("u4"), 10e18, 10e18);
        assertEq(factory.activeVaults(poolId), 3);
    }

    // F1: only its vaults report; a closing counts once, and a closed vault may publish it again
    function test_onlyItsVaultsReportAndAClosingCountsOnce() public {
        vm.startPrank(makeAddr("stranger"));
        vm.expectRevert(ChaserFactory.NotVault.selector);
        factory.vaultClosed();
        vm.expectRevert(ChaserFactory.NotVault.selector);
        factory.vaultMoved(0, 960);
        vm.expectRevert(ChaserFactory.NotVault.selector);
        factory.vaultPaused(true);
        vm.stopPrank();

        ChaserVault v = _create(owner, 10e18, 10e18);
        _create(makeAddr("other"), 10e18, 10e18);
        vm.startPrank(address(v));
        vm.expectEmit(address(factory));
        emit ChaserFactory.VaultMoved(poolId, address(v), 0, 960);
        factory.vaultMoved(0, 960);
        vm.expectEmit(address(factory));
        emit ChaserFactory.VaultPaused(poolId, address(v), true);
        factory.vaultPaused(true);
        factory.vaultClosed();
        assertEq(factory.activeVaults(poolId), 1);
        vm.expectEmit(address(factory));
        emit ChaserFactory.VaultClosed(poolId, address(v));
        factory.vaultClosed();
        assertEq(factory.activeVaults(poolId), 1);
        // a closed vault reports no more moves or pauses
        vm.expectRevert(ChaserFactory.NotVault.selector);
        factory.vaultMoved(0, 960);
        vm.expectRevert(ChaserFactory.NotVault.selector);
        factory.vaultPaused(false);
        vm.stopPrank();
    }

    // nobody can spend another user's approval: the tokens always come from the caller
    function test_approvalOfOneUserCannotBeUsedByAnother() public {
        token0.mint(owner, 10e18);
        token1.mint(owner, 10e18);
        vm.startPrank(owner);
        token0.approve(address(factory), 10e18);
        token1.approve(address(factory), 10e18);
        vm.stopPrank();
        address stranger = makeAddr("stranger");
        vm.deal(stranger, RESERVE);
        int24 tick = _tick();
        vm.prank(stranger);
        vm.expectRevert();
        factory.create{value: RESERVE}(poolId, 10e18, 10e18, tick, SPACING);
        assertEq(token0.balanceOf(owner), 10e18);
    }

    function test_theFactoryCannotTouchAVault() public {
        ChaserVault v = _create(owner, 10e18, 10e18);
        vm.startPrank(address(factory));
        vm.expectRevert(ChaserVault.NotOwner.selector);
        v.withdraw(address(factory));
        vm.expectRevert(ChaserVault.NotOwner.selector);
        v.setPaused(true);
        vm.stopPrank();
    }

    function test_constructorRefusesBadPools() public {
        ChaserFactory.PoolConfig memory p = _config();
        p.widthTicks = 900;
        _expectBadFactory(p);
        p = _config();
        p.maxDeviationTicks = WIDTH + 1;
        _expectBadFactory(p);
        p = _config();
        p.maxDeviationTicks = 0;
        _expectBadFactory(p);
        p = _config();
        p.reactive = address(0);
        _expectBadFactory(p);
        p = _config();
        p.maxVaults = 0;
        _expectBadFactory(p);
        p = _config();
        p.minLiquidity = 0;
        _expectBadFactory(p);

        ChaserFactory.PoolConfig[] memory twice = new ChaserFactory.PoolConfig[](2);
        twice[0] = _config();
        twice[1] = _config();
        _expectBadFactoryWith(proxy, address(permit2), twice);

        _expectBadFactoryWith(proxy, address(permit2), new ChaserFactory.PoolConfig[](0));
    }

    function test_poolListIsReadable() public view {
        PoolId[] memory ids = factory.poolIds();
        assertEq(ids.length, 1);
        assertEq(PoolId.unwrap(ids[0]), PoolId.unwrap(poolId));
        assertEq(factory.poolConfig(poolId).reactive, rc);
    }

    function test_constructorRefusesEachBadValueAlone() public {
        _expectBadFactoryWith(address(0), address(permit2), _one(_config()));
        _expectBadFactoryWith(proxy, address(0), _one(_config()));
        ChaserFactory.PoolConfig memory p = _config();
        p.reactive = address(0);
        _expectBadFactory(p);
        p = _config();
        p.key.tickSpacing = 0;
        _expectBadFactory(p);
        p = _config();
        p.key.tickSpacing = -SPACING;
        _expectBadFactory(p);
        p = _config();
        p.maxDeviationTicks = -1;
        _expectBadFactory(p);
    }

    // each pair is bad on both sides, so a check that only fires when exactly one side is bad still refuses it
    function test_constructorRefusesBadPairs() public {
        ChaserFactory.PoolConfig memory p = _config();
        p.reactive = address(0);
        p.key.tickSpacing = -SPACING;
        p.widthTicks = WIDTH;
        _expectBadFactory(p);
        p = _config();
        p.key.tickSpacing = 0;
        p.widthTicks = 0;
        _expectBadFactory(p);
        p = _config();
        p.widthTicks = 900;
        p.maxDeviationTicks = 0;
        _expectBadFactory(p);
    }

    function test_constructorAcceptsADeviationEqualToTheWidth() public {
        ChaserFactory.PoolConfig memory p = _config();
        p.maxDeviationTicks = WIDTH;
        assertEq(_newFactory(p).poolConfig(poolId).maxDeviationTicks, WIDTH);
    }

    // the slippage is the difference of two ticks: 64 against 63 is one tick, though their bits differ widely
    function test_slippageIsTheTickDifference() public {
        _moveTo(64);
        assertEq(_tick(), 64);
        _createIn(factory, poolId, 10e18, 10e18, 63, 1, "");
    }

    function test_slippageBoundsAreInclusive() public {
        int24 tick = _tick();
        _createIn(factory, poolId, 10e18, 10e18, tick, 0, "");
        _createIn(factory, poolId, 10e18, 10e18, tick - 5, 5, "");
        _createIn(factory, poolId, 10e18, 10e18, tick + 5, 5, "");
    }

    function test_slippagePastTheBoundsIsRefused() public {
        int24 tick = _tick();
        _createIn(
            factory,
            poolId,
            10e18,
            10e18,
            tick + 6,
            5,
            abi.encodeWithSelector(ChaserFactory.PriceMoved.selector, tick, tick + 6)
        );
        _createIn(
            factory,
            poolId,
            10e18,
            10e18,
            tick - 5,
            -1,
            abi.encodeWithSelector(ChaserFactory.PriceMoved.selector, tick, tick - 5)
        );
    }

    function test_rangeMayEndAtTheHighestUsableTick() public {
        int24 start = TickMath.maxUsableTick(SPACING) - WIDTH / 2;
        (ChaserFactory f, PoolId id) = _edgeFactory(start);
        ChaserVault v = ChaserVault(payable(_createIn(f, id, 1e6, 1e30, start, 0, "")));
        assertEq(v.tickUpper(), TickMath.maxUsableTick(SPACING));
    }

    // a range from the lowest usable tick is within bounds, but v4-periphery rounds its token0 liquidity down to 0
    function test_rangeAtTheLowestUsableTickIsTooSmall() public {
        int24 start = TickMath.minUsableTick(SPACING) + WIDTH / 2;
        (ChaserFactory f, PoolId id) = _edgeFactory(start);
        _createIn(f, id, 1e30, 1e6, start, 0, abi.encodeWithSelector(ChaserFactory.DepositTooSmall.selector));
    }

    function test_rangePastTheLowestUsableTickIsRefused() public {
        int24 start = TickMath.minUsableTick(SPACING);
        (ChaserFactory f, PoolId id) = _edgeFactory(start);
        _createIn(f, id, 1e30, 1e6, start, 0, abi.encodeWithSelector(ChaserFactory.InvalidParams.selector));
    }

    function test_rangePastTheHighestUsableTickIsRefused() public {
        int24 start = TickMath.maxUsableTick(SPACING);
        (ChaserFactory f, PoolId id) = _edgeFactory(start);
        _createIn(f, id, 1e6, 1e30, start, 0, abi.encodeWithSelector(ChaserFactory.InvalidParams.selector));
    }

    function test_depositOfExactlyTheMinimumLiquidityIsAccepted() public {
        uint128 liquidity = LiquidityAmounts.getLiquidityForAmounts(
            TickMath.getSqrtPriceAtTick(_tick()),
            TickMath.getSqrtPriceAtTick(LOWER),
            TickMath.getSqrtPriceAtTick(UPPER),
            10e18,
            10e18
        );
        ChaserFactory.PoolConfig memory p = _config();
        p.minLiquidity = liquidity;
        ChaserFactory f = _newFactory(p);
        _createIn(f, poolId, 10e18, 10e18, _tick(), 0, "");
    }

    function test_noReserveMakesNoProxyDeposit() public {
        ChaserFactory.PoolConfig memory p = _config();
        p.reserveWei = 0;
        ChaserFactory f = _newFactory(p);
        vm.expectCall(proxy, abi.encodeWithSelector(ICallbackReserve.depositTo.selector), 0);
        address v = _createIn(f, poolId, 10e18, 10e18, _tick(), 0, "");
        assertEq(_reserveOf(v), 0);
    }

    function test_negativeTicksRoundDownWhenCreating() public {
        _moveTo(-1337);
        assertEq(_tick(), -1337);
        ChaserVault v = ChaserVault(payable(_createIn(factory, poolId, 10e18, 10e18, -1337, 0, "")));
        assertEq(v.tickLower(), -1380 - WIDTH / 2);
        assertEq(v.tickUpper(), -1380 + WIDTH / 2);

        _moveTo(-120);
        assertEq(_tick(), -120);
        v = ChaserVault(payable(_createIn(factory, poolId, 10e18, 10e18, -120, 0, "")));
        assertEq(v.tickLower(), -120 - WIDTH / 2);
        assertEq(v.tickUpper(), -120 + WIDTH / 2);
    }

    /// Deploys in its own call, so a refused constructor does not end the calling test.
    function deployFactory(address proxy_, address permit2_, ChaserFactory.PoolConfig[] memory pools)
        external
        returns (address)
    {
        return address(new ChaserFactory(IPayable(payable(proxy_)), posm, IAllowanceTransfer(permit2_), pools));
    }

    function _expectBadFactory(ChaserFactory.PoolConfig memory p) internal {
        _expectBadFactoryWith(proxy, address(permit2), _one(p));
    }

    function _expectBadFactoryWith(address proxy_, address permit2_, ChaserFactory.PoolConfig[] memory pools) internal {
        try this.deployFactory(proxy_, permit2_, pools) {
            fail();
        } catch (bytes memory err) {
            assertEq(bytes4(err), ChaserFactory.InvalidParams.selector);
        }
    }

    function _one(ChaserFactory.PoolConfig memory p) internal pure returns (ChaserFactory.PoolConfig[] memory pools) {
        pools = new ChaserFactory.PoolConfig[](1);
        pools[0] = p;
    }

    /// A second pool of the same tokens that starts at `startTick`, with a factory that accepts any liquidity.
    function _edgeFactory(int24 startTick) internal returns (ChaserFactory f, PoolId id) {
        PoolKey memory k = PoolKey(key.currency0, key.currency1, 500, SPACING, IHooks(address(0)));
        manager.initialize(k, TickMath.getSqrtPriceAtTick(startTick));
        ChaserFactory.PoolConfig memory p = _config();
        p.key = k;
        p.minLiquidity = 1;
        f = _newFactory(p);
        id = k.toId();
    }

    /// `owner` creates a vault in `f`; a non-empty `err` is the revert expected instead.
    function _createIn(
        ChaserFactory f,
        PoolId id,
        uint128 amount0,
        uint128 amount1,
        int24 expectedTick,
        int24 maxSlippage,
        bytes memory err
    ) internal returns (address v) {
        token0.mint(owner, amount0);
        token1.mint(owner, amount1);
        uint256 reserve = f.poolConfig(id).reserveWei;
        vm.deal(owner, reserve);
        vm.startPrank(owner);
        token0.approve(address(f), amount0);
        token1.approve(address(f), amount1);
        if (err.length > 0) vm.expectRevert(err);
        v = f.create{value: reserve}(id, amount0, amount1, expectedTick, maxSlippage);
        vm.stopPrank();
    }
}
