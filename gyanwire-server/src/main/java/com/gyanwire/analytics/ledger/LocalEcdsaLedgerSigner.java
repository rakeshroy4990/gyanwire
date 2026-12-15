package com.gyanwire.analytics.ledger;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.util.Base64;

@Component
@ConditionalOnProperty(name = "app.analytics.ledger-signer-provider", havingValue = "local", matchIfMissing = true)
public class LocalEcdsaLedgerSigner implements LedgerSigner {

    private final KeyPair keyPair;

    public LocalEcdsaLedgerSigner() {
        try {
            KeyPairGenerator gen = KeyPairGenerator.getInstance("EC");
            gen.initialize(new ECGenParameterSpec("secp256r1"));
            this.keyPair = gen.generateKeyPair();
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to initialize local ECDSA P-256 signer.", ex);
        }
    }

    @Override
    public String keyId() {
        return "local-ecdsa-p256";
    }

    @Override
    public String signBase64(byte[] payload) {
        try {
            Signature sig = Signature.getInstance("SHA256withECDSA");
            sig.initSign(keyPair.getPrivate());
            sig.update(payload);
            return Base64.getEncoder().encodeToString(sig.sign());
        } catch (Exception ex) {
            throw new IllegalStateException("ECDSA signing failed.", ex);
        }
    }

    @Override
    public boolean verifyBase64(byte[] payload, String signatureB64) {
        try {
            Signature sig = Signature.getInstance("SHA256withECDSA");
            sig.initVerify(keyPair.getPublic());
            sig.update(payload);
            return sig.verify(Base64.getDecoder().decode(signatureB64));
        } catch (Exception ex) {
            return false;
        }
    }
}
