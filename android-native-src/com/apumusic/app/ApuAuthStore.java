package com.apumusic.app;

import android.content.Context;
import android.content.SharedPreferences;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * Persists Google / YouTube Music session cookies & user profile on device,
 * and computes SAPISIDHASH Authorization headers for authenticated InnerTube API calls.
 */
public final class ApuAuthStore {
    private static final String PREFS = "apu_music_native_auth_v1";
    private static final String KEY_COOKIE = "ytm_cookie";
    private static final String KEY_NAME = "ytm_name";
    private static final String KEY_EMAIL = "ytm_email";
    private static final String KEY_PHOTO = "ytm_photo";

    private ApuAuthStore() {}

    public static void saveCookie(Context ctx, String cookie) {
        SharedPreferences sp = ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        sp.edit().putString(KEY_COOKIE, cookie == null ? "" : cookie.trim()).apply();
    }

    public static String getCookie(Context ctx) {
        SharedPreferences sp = ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        return sp.getString(KEY_COOKIE, "");
    }

    public static void saveProfile(Context ctx, String name, String email, String photo) {
        SharedPreferences sp = ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        sp.edit()
            .putString(KEY_NAME, name == null ? "" : name)
            .putString(KEY_EMAIL, email == null ? "" : email)
            .putString(KEY_PHOTO, photo == null ? "" : photo)
            .apply();
    }

    public static String getName(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_NAME, "");
    }

    public static String getEmail(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_EMAIL, "");
    }

    public static String getPhoto(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_PHOTO, "");
    }

    public static void clear(Context ctx) {
        SharedPreferences sp = ctx.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        sp.edit().clear().apply();
    }

    public static boolean isSignedIn(Context ctx) {
        String sapisid = extractCookieValue(getCookie(ctx), "SAPISID");
        if (sapisid.isEmpty()) {
            sapisid = extractCookieValue(getCookie(ctx), "__Secure-3PAPISID");
        }
        return !sapisid.isEmpty();
    }

    public static String extractCookieValue(String cookieHeader, String key) {
        if (cookieHeader == null || cookieHeader.isEmpty()) return "";
        String[] pairs = cookieHeader.split(";");
        for (String pair : pairs) {
            String trimmed = pair.trim();
            int eq = trimmed.indexOf('=');
            if (eq > 0) {
                String k = trimmed.substring(0, eq).trim();
                if (k.equals(key)) {
                    return trimmed.substring(eq + 1).trim();
                }
            }
        }
        return "";
    }

    public static String computeSapisidHash(String cookieHeader, String origin) {
        String sapisid = extractCookieValue(cookieHeader, "SAPISID");
        if (sapisid.isEmpty()) {
            sapisid = extractCookieValue(cookieHeader, "__Secure-3PAPISID");
        }
        if (sapisid.isEmpty()) return "";
        try {
            long ts = System.currentTimeMillis() / 1000L;
            String input = ts + " " + sapisid + " " + origin;
            MessageDigest md = MessageDigest.getInstance("SHA-1");
            byte[] digest = md.digest(input.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder();
            for (byte b : digest) {
                hex.append(String.format("%02x", b & 0xff));
            }
            return "SAPISIDHASH " + ts + "_" + hex;
        } catch (Exception e) {
            return "";
        }
    }
}
