package com.gyanwire.analytics.backtest;

import org.springframework.stereotype.Component;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.HashMap;
import java.util.Map;

/**
 * Indian equity capital gains tax model with:
 * - Effective-dated slabs: Pre-23 Jul 2024 (STCG 15%, LTCG 10% > ₹1.0L) vs Post-23 Jul 2024 (STCG 20%, LTCG 12.5% > ₹1.25L)
 * - 31 Jan 2018 grandfathering (Sec 112A): `cost = max(actual, min(fmv_2018_01_31, sale_price))`
 * - Apr 1 – Mar 31 Indian Financial Year LTCG exemption tracking
 * - Loss carry-forward (STCL offsets STCG + LTCG; LTCL offsets LTCG only)
 * - 4% Health & Education Cess
 * - Dividend TDS (10%) and idle cash liquid-fund yield (net of tax)
 */
@Component
public class IndianTaxModel {

    public static final LocalDate BUDGET_2024_CUTOFF = LocalDate.of(2024, 7, 23);
    public static final LocalDate GRANDFATHER_DATE = LocalDate.of(2018, 1, 31);
    public static final double CESS_RATE = 0.04;
    public static final double DIVIDEND_TDS_RATE = 0.10;

    public static final class TaxLedgerState {
        private final Map<Integer, Double> fyLtcgExemptionUsed = new HashMap<>();
        private double carriedStcl = 0.0;
        private double carriedLtcl = 0.0;
        private double cumulativeTaxPaid = 0.0;

        public double getCarriedStcl() { return carriedStcl; }
        public double getCarriedLtcl() { return carriedLtcl; }
        public double getCumulativeTaxPaid() { return cumulativeTaxPaid; }
        public double exemptionUsedInFy(int fyEndYear) { return fyLtcgExemptionUsed.getOrDefault(fyEndYear, 0.0); }
    }

    public record TaxResult(
            boolean isLongTerm,
            int indianFyEndYear,
            double effectiveCostPerShare,
            double grossGainInr,
            double exemptionAppliedInr,
            double lossOffsetInr,
            double taxableGainInr,
            double taxWithCessInr) {}

    /**
     * Indian Financial Year: Apr 1 (Y-1) to Mar 31 (Y) -> returns Y (e.g., 2024-07-25 -> FY2025).
     */
    public static int indianFyEndYear(LocalDate date) {
        return date.getMonthValue() >= 4 ? date.getYear() + 1 : date.getYear();
    }

    public TaxResult settleRealizedLot(
            TaxLedgerState state,
            LocalDate buyDate,
            LocalDate sellDate,
            double quantity,
            double actualBuyPrice,
            Double fmvJan312018,
            double sellPrice) {
        if (quantity <= 0.0) {
            return new TaxResult(false, indianFyEndYear(sellDate), actualBuyPrice, 0, 0, 0, 0, 0);
        }
        long heldDays = ChronoUnit.DAYS.between(buyDate, sellDate);
        boolean isLtcg = heldDays > 365;
        int fy = indianFyEndYear(sellDate);

        double effBuy = actualBuyPrice;
        if (isLtcg && !buyDate.isAfter(GRANDFATHER_DATE) && fmvJan312018 != null && fmvJan312018 > 0) {
            effBuy = Math.max(actualBuyPrice, Math.min(fmvJan312018, sellPrice));
        }

        double grossGain = (sellPrice - effBuy) * quantity;
        if (grossGain <= 0.0) {
            double loss = -grossGain;
            if (isLtcg) {
                state.carriedLtcl += loss;
            } else {
                state.carriedStcl += loss;
            }
            return new TaxResult(isLtcg, fy, effBuy, grossGain, 0, 0, 0, 0);
        }

        double remaining = grossGain;
        double lossOffset = 0.0;

        // Apply carried losses per Indian Income Tax Act rules
        if (isLtcg) {
            double useLtcl = Math.min(remaining, state.carriedLtcl);
            state.carriedLtcl -= useLtcl;
            remaining -= useLtcl;
            lossOffset += useLtcl;

            double useStcl = Math.min(remaining, state.carriedStcl);
            state.carriedStcl -= useStcl;
            remaining -= useStcl;
            lossOffset += useStcl;
        } else {
            double useStcl = Math.min(remaining, state.carriedStcl);
            state.carriedStcl -= useStcl;
            remaining -= useStcl;
            lossOffset += useStcl;
        }

        boolean postBudget2024 = !sellDate.isBefore(BUDGET_2024_CUTOFF);
        double exemptionApplied = 0.0;
        double baseRate;
        if (isLtcg) {
            double annualLimit = postBudget2024 ? 125_000.0 : 100_000.0;
            double used = state.fyLtcgExemptionUsed.getOrDefault(fy, 0.0);
            double avail = Math.max(0.0, annualLimit - used);
            exemptionApplied = Math.min(remaining, avail);
            state.fyLtcgExemptionUsed.put(fy, used + exemptionApplied);
            remaining -= exemptionApplied;
            baseRate = postBudget2024 ? 0.125 : 0.10;
        } else {
            baseRate = postBudget2024 ? 0.20 : 0.15;
        }

        double baseTax = remaining * baseRate;
        double totalTax = baseTax * (1.0 + CESS_RATE);
        state.cumulativeTaxPaid += totalTax;

        return new TaxResult(isLtcg, fy, effBuy, grossGain, exemptionApplied, lossOffset, remaining, totalTax);
    }

    public double netDividendAfterTds(double grossDividendInr) {
        return Math.max(0.0, grossDividendInr) * (1.0 - DIVIDEND_TDS_RATE);
    }

    public double dailyIdleCashYield(double cashInr, double annualLiquidYieldRate) {
        double r = annualLiquidYieldRate <= 0 ? 0.06 : annualLiquidYieldRate;
        return Math.max(0.0, cashInr) * (r / 252.0);
    }
}
