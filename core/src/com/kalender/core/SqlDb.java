package com.kalender.core;

import java.util.List;
import java.util.Map;

/**
 * Minimale Datenbank-Abstraktion.
 *
 * Android: SQLiteDatabase (android.database.sqlite) in AndroidSqlDb.
 * Desktop:  sqlite-jdbc in JdbcSqlDb (nur fuer Tests und den lokalen Testserver).
 *
 * Alle Argumente werden als Prepared-Statement-Parameter gebunden.
 * Erlaubte Argumenttypen: null, String, Long/Integer, Double, Boolean (-> 0/1).
 */
public interface SqlDb {

    void exec(String sql, Object... args);

    /** Fuehrt ein INSERT/UPDATE/DELETE aus und liefert die Anzahl betroffener Zeilen. */
    int update(String sql, Object... args);

    List<Map<String, Object>> query(String sql, Object... args);

    void begin();

    void commit();

    void rollback();

    void close();
}
