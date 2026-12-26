package com.kalender.core;

/** Fachlicher Fehler mit einer fuer Endanwender geeigneten deutschen Meldung. */
public class ApiException extends RuntimeException {
    public ApiException(String message) {
        super(message);
    }
}
