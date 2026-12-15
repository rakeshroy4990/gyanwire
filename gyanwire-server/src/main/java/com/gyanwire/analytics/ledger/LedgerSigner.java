package com.gyanwire.analytics.ledger;

/**
 * Asymmetric cryptographic signer for `signal_ledger` rows so DB write access alone
 * cannot forge or recompute the historical hash chain.
 */
public interface LedgerSigner {

    String keyId();

    String signBase64(byte[] payload);

    boolean verifyBase64(byte[] payload, String signatureB64);
}
