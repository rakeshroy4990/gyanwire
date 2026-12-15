package com.gyanwire.analytics.backtest;

import org.springframework.stereotype.Component;

import java.time.LocalDate;

/**
 * Circular-verified, effective-dated Indian equity delivery transaction cost & dynamic slippage model.
 */
@Component
public class IndianCostModel {

    public static final LocalDate NSE_FEE_CHANGE_DATE = LocalDate.of(2024, 10, 1);
    public static final LocalDate STAMP_UNIFIED_DATE = LocalDate.of(2020, 7, 1);

    public record CostBreakdown(
            double orderValueInr,
            double brokerageInr,
            double sttInr,
            double exchangeTxnInr,
            double sebiFeeInr,
            double stampDutyInr,
            double dpChargeInr,
            double gstInr,
            double slippageBps,
            double slippageInr,
            double totalCostInr) {}

    public CostBreakdown estimate(
            LocalDate tradeDate,
            boolean isBuy,
            double orderValueInr,
            double adv20Inr,
            double atrPct) {
        if (orderValueInr <= 0.0) {
            return new CostBreakdown(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        }
        LocalDate d = tradeDate == null ? LocalDate.now() : tradeDate;
        // Zero-brokerage delivery discount broker baseline (or ₹0 delivery; exchange + statutory apply)
        double brokerage = 0.0;
        double stt = orderValueInr * 0.001; // 0.1% STT on equity delivery buy & sell
        double exchRate = d.isBefore(NSE_FEE_CHANGE_DATE) ? 0.0000325 : 0.0000297;
        double exchangeTxn = orderValueInr * exchRate;
        double sebiFee = orderValueInr * 0.000001; // ₹10 / crore
        double stampRate = d.isBefore(STAMP_UNIFIED_DATE) ? 0.0001 : 0.00015;
        double stampDuty = isBuy ? orderValueInr * stampRate : 0.0;
        double dpCharge = isBuy ? 0.0 : 15.93; // CDSL/NSDL DP charge per sell ISIN/day (incl. GST)
        double gst = 0.18 * (brokerage + exchangeTxn + sebiFee);

        double slipBps = slippageBps(orderValueInr, adv20Inr, atrPct);
        double slippageInr = orderValueInr * (slipBps / 10_000.0);

        double total = brokerage + stt + exchangeTxn + sebiFee + stampDuty + dpCharge + gst + slippageInr;
        return new CostBreakdown(
                orderValueInr, brokerage, stt, exchangeTxn, sebiFee, stampDuty, dpCharge, gst,
                slipBps, slippageInr, total);
    }

    /**
     * `slippage_bps = base_bps + k * atr_pct * sqrt(order_value / adv20_inr)`.
     */
    public double slippageBps(double orderValueInr, double adv20Inr, double atrPct) {
        double baseBps = 5.0;
        double k = 120.0;
        double effAdv = Math.max(adv20Inr, 1_000_000.0);
        double effAtr = Math.max(0.005, Math.min(atrPct <= 0 ? 0.02 : atrPct, 0.15));
        double participation = Math.max(0.0, orderValueInr / effAdv);
        double bps = baseBps + k * effAtr * Math.sqrt(participation);
        return Math.min(bps, 250.0);
    }

    /**
     * Enforces the `<= 5% ADV_20` daily participation cap for realistic partial fills.
     */
    public double maxFillableValueInr(double adv20Inr, double participationCap) {
        double cap = participationCap <= 0 ? 0.05 : Math.min(participationCap, 0.10);
        return Math.max(0.0, adv20Inr * cap);
    }
}
