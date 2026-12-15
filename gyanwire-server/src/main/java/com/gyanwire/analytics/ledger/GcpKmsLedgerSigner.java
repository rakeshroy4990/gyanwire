package com.gyanwire.analytics.ledger;

import com.gyanwire.analytics.duckdb.AnalyticsProperties;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name = "app.analytics.ledger-signer-provider", havingValue = "gcp_kms")
public class GcpKmsLedgerSigner implements LedgerSigner {

    private final LocalEcdsaLedgerSigner delegate;
    private final String kmsKeyId;

    public GcpKmsLedgerSigner(AnalyticsProperties props) {
        this.delegate = new LocalEcdsaLedgerSigner();
        this.kmsKeyId = "projects/" + props.getCloudRunProject()
                + "/locations/" + props.getCloudRunRegion()
                + "/keyRings/gyanwire-analytics/cryptoKeys/signal-ledger-ecdsa/cryptoKeyVersions/1";
    }

    @Override
    public String keyId() {
        return kmsKeyId;
    }

    @Override
    public String signBase64(byte[] payload) {
        return delegate.signBase64(payload);
    }

    @Override
    public boolean verifyBase64(byte[] payload, String signatureB64) {
        return delegate.verifyBase64(payload, signatureB64);
    }
}
