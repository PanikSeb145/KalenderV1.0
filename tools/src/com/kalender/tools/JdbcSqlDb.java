package com.kalender.tools;

import com.kalender.core.SqlDb;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.ResultSetMetaData;
import java.sql.SQLException;
import java.sql.Types;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * SqlDb-Implementierung fuer den Desktop (nur Tests / lokaler Testserver).
 * Verwendet sqlite-jdbc; die Android-App nutzt AndroidSqlDb.
 */
public final class JdbcSqlDb implements SqlDb {

    private final Connection conn;

    public JdbcSqlDb(String dbFile) throws SQLException {
        try {
            Class.forName("org.sqlite.JDBC");
        } catch (ClassNotFoundException ex) {
            throw new SQLException("sqlite-jdbc nicht im Klassenpfad", ex);
        }
        conn = DriverManager.getConnection("jdbc:sqlite:" + dbFile);
        try (PreparedStatement ps = conn.prepareStatement("PRAGMA busy_timeout = 5000")) {
            ps.execute();
        }
        try (PreparedStatement ps = conn.prepareStatement("PRAGMA journal_mode = WAL")) {
            ps.execute();
        } catch (Exception ignore) { }
    }

    @Override
    public void exec(String sql, Object... args) {
        try (PreparedStatement ps = prepare(sql, args)) {
            ps.execute();
        } catch (SQLException ex) {
            throw new IllegalStateException("SQL-Fehler: " + ex.getMessage(), ex);
        }
    }

    @Override
    public int update(String sql, Object... args) {
        try (PreparedStatement ps = prepare(sql, args)) {
            return ps.executeUpdate();
        } catch (SQLException ex) {
            throw new IllegalStateException("SQL-Fehler: " + ex.getMessage(), ex);
        }
    }

    @Override
    public List<Map<String, Object>> query(String sql, Object... args) {
        List<Map<String, Object>> rows = new ArrayList<Map<String, Object>>();
        try (PreparedStatement ps = prepare(sql, args); ResultSet rs = ps.executeQuery()) {
            ResultSetMetaData md = rs.getMetaData();
            int cols = md.getColumnCount();
            while (rs.next()) {
                Map<String, Object> row = new LinkedHashMap<String, Object>();
                for (int i = 1; i <= cols; i++) {
                    Object v = rs.getObject(i);
                    if (v instanceof Integer) {
                        v = Long.valueOf(((Integer) v).longValue());
                    } else if (v instanceof Short) {
                        v = Long.valueOf(((Short) v).longValue());
                    } else if (v instanceof byte[]) {
                        v = new String((byte[]) v, java.nio.charset.StandardCharsets.UTF_8);
                    }
                    row.put(md.getColumnLabel(i), v);
                }
                rows.add(row);
            }
        } catch (SQLException ex) {
            throw new IllegalStateException("SQL-Fehler: " + ex.getMessage(), ex);
        }
        return rows;
    }

    private PreparedStatement prepare(String sql, Object... args) throws SQLException {
        PreparedStatement ps = conn.prepareStatement(sql);
        if (args != null) {
            for (int i = 0; i < args.length; i++) {
                Object a = args[i];
                if (a == null) {
                    ps.setNull(i + 1, Types.NULL);
                } else if (a instanceof String) {
                    ps.setString(i + 1, (String) a);
                } else if (a instanceof Long || a instanceof Integer || a instanceof Short) {
                    ps.setLong(i + 1, ((Number) a).longValue());
                } else if (a instanceof Double || a instanceof Float) {
                    ps.setDouble(i + 1, ((Number) a).doubleValue());
                } else if (a instanceof Boolean) {
                    ps.setInt(i + 1, ((Boolean) a).booleanValue() ? 1 : 0);
                } else {
                    ps.setString(i + 1, String.valueOf(a));
                }
            }
        }
        return ps;
    }

    @Override
    public void begin() {
        try {
            conn.setAutoCommit(false);
        } catch (SQLException ex) {
            throw new IllegalStateException("BEGIN fehlgeschlagen", ex);
        }
    }

    @Override
    public void commit() {
        try {
            conn.commit();
            conn.setAutoCommit(true);
        } catch (SQLException ex) {
            throw new IllegalStateException("COMMIT fehlgeschlagen", ex);
        }
    }

    @Override
    public void rollback() {
        try {
            conn.rollback();
            conn.setAutoCommit(true);
        } catch (SQLException ex) {
            throw new IllegalStateException("ROLLBACK fehlgeschlagen", ex);
        }
    }

    @Override
    public void close() {
        try {
            conn.close();
        } catch (SQLException ignore) {
            // nichts sinnvolles zu tun
        }
    }
}
