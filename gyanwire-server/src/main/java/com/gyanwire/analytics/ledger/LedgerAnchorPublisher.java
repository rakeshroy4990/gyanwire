package com.gyanwire.analytics.ledger;

import java.time.LocalDate;

/**
 * Publishes the daily signed `signal_ledger` chain root to a WORM destination
 * (GCS Bucket-Lock retention object in cloud; append-only local anchor file in dev).
 */
public interface LedgerAnchorPublisher {

    String publishDailyAnchor(LocalDate anchorDate, String rootHash, String signatureB64, long rowCount);
}
