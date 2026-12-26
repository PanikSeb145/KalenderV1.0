package com.kalender.core;

import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

/**
 * Passwort-Hashing mit PBKDF2-HMAC-SHA256.
 *
 * Format: pbkdf2-sha256$<iterationen>$<salt-base64>$<hash-base64>
 *
 * Dasselbe Format und dieselben Parameter verwendet die Admin-Anwendung (C#,
 * Rfc2898DeriveBytes mit HashAlgorithmName.SHA256), damit Kontodateien
 * kompatibel ausgetauscht werden koennen. Klartextpasswoerter werden weder in
 * der App noch in der Admin-App gespeichert.
 */
public final class Crypto {

    public static final String ALGORITHM = "pbkdf2-sha256";
    public static final int ITERATIONS = 210000;
    public static final int SALT_BYTES = 16;
    public static final int KEY_BITS = 256;
    private static final int MAX_ITERATIONS = 2000000;
    private static final int MIN_ITERATIONS = 1000;

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String PW_UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
    private static final String PW_LOWER = "abcdefghijkmnopqrstuvwxyz";
    private static final String PW_DIGITS = "23456789";
    private static final String PW_SYMBOLS = "!@#$%&*?-+";

    private Crypto() {
    }

    /** Erzeugt einen neuen Passwort-Hash mit zufaelligem Salt. */
    public static String hashPassword(String password) {
        if (password == null) {
            throw new IllegalArgumentException("Passwort darf nicht null sein");
        }
        byte[] salt = new byte[SALT_BYTES];
        RANDOM.nextBytes(salt);
        byte[] hash = derive(password, salt, ITERATIONS, KEY_BITS);
        return ALGORITHM + "$" + ITERATIONS + "$" + enc(salt) + "$" + enc(hash);
    }

    /** Prueft ein Passwort gegen einen gespeicherten Hash (konstante Laufzeit beim Vergleich). */
    public static boolean verifyPassword(String password, String stored) {
        if (password == null || stored == null) {
            return false;
        }
        String[] parts = stored.split("\\$");
        if (parts.length != 4 || !ALGORITHM.equals(parts[0])) {
            return false;
        }
        int iterations;
        try {
            iterations = Integer.parseInt(parts[1]);
        } catch (NumberFormatException ex) {
            return false;
        }
        if (iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
            return false;
        }
        byte[] salt;
        byte[] expected;
        try {
            salt = Base64.getDecoder().decode(parts[2]);
            expected = Base64.getDecoder().decode(parts[3]);
        } catch (IllegalArgumentException ex) {
            return false;
        }
        if (salt.length < 8 || salt.length > 64 || expected.length < 16 || expected.length > 64) {
            return false;
        }
        byte[] actual = derive(password, salt, iterations, expected.length * 8);
        return MessageDigest.isEqual(expected, actual);
    }

    /** Grundlegende Formatpruefung eines importierten Hashes (ohne Passwortpruefung). */
    public static boolean isSupportedHash(String stored) {
        if (stored == null) {
            return false;
        }
        String[] parts = stored.split("\\$");
        if (parts.length != 4 || !ALGORITHM.equals(parts[0])) {
            return false;
        }
        int iterations;
        try {
            iterations = Integer.parseInt(parts[1]);
        } catch (NumberFormatException ex) {
            return false;
        }
        if (iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) {
            return false;
        }
        try {
            byte[] salt = Base64.getDecoder().decode(parts[2]);
            byte[] hash = Base64.getDecoder().decode(parts[3]);
            return salt.length >= 8 && salt.length <= 64 && hash.length >= 16 && hash.length <= 64;
        } catch (IllegalArgumentException ex) {
            return false;
        }
    }

    /** PBKDF2-HMAC-SHA256 (UTF-8-kodiertes Passwort, wie Rfc2898DeriveBytes in .NET). */
    public static byte[] derive(String password, byte[] salt, int iterations, int keyBits) {
        PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, iterations, keyBits);
        try {
            SecretKeyFactory factory = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
            return factory.generateSecret(spec).getEncoded();
        } catch (Exception ex) {
            throw new IllegalStateException("PBKDF2WithHmacSHA256 nicht verfuegbar", ex);
        } finally {
            spec.clearPassword();
        }
    }

    /** Erzeugt ein zufaelliges Passwort (fuer Tests/Admin-Kompatibilitaet). */
    public static String generatePassword(int length) {
        if (length < 8) {
            length = 8;
        }
        String all = PW_UPPER + PW_LOWER + PW_DIGITS + PW_SYMBOLS;
        char[] result = new char[length];
        result[0] = PW_UPPER.charAt(RANDOM.nextInt(PW_UPPER.length()));
        result[1] = PW_LOWER.charAt(RANDOM.nextInt(PW_LOWER.length()));
        result[2] = PW_DIGITS.charAt(RANDOM.nextInt(PW_DIGITS.length()));
        result[3] = PW_SYMBOLS.charAt(RANDOM.nextInt(PW_SYMBOLS.length()));
        for (int i = 4; i < length; i++) {
            result[i] = all.charAt(RANDOM.nextInt(all.length()));
        }
        for (int i = length - 1; i > 0; i--) {
            int j = RANDOM.nextInt(i + 1);
            char tmp = result[i];
            result[i] = result[j];
            result[j] = tmp;
        }
        return new String(result);
    }

    private static String enc(byte[] bytes) {
        return Base64.getEncoder().encodeToString(bytes);
    }
}
