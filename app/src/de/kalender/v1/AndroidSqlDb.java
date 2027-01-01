package de.kalender.v1;

import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteStatement;

import com.kalender.core.SqlDb;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * SqlDb-Implementierung auf Basis der Android-SQLite-API (android.database.sqlite).
 * Es wird dieselbe Datenbankdatei "kalender.db" im privaten App-Verzeichnis verwendet.
 */
public final class AndroidSqlDb implements SqlDb {

    private final SQLiteDatabase db;
    private boolean inTransaction;

    public AndroidSqlDb(Context ctx, String name) {
        db = ctx.openOrCreateDatabase(name, Context.MODE_PRIVATE, null);
        try {
            db.rawQuery("PRAGMA busy_timeout = 5000", null).close();
        } catch (Exception ignore) { }
        try {
            db.rawQuery("PRAGMA journal_mode = WAL", null).close();
        } catch (Exception ignore) { }
    }

    @Override
    public void exec(String sql, Object... args) {
        try {
            db.execSQL(sql, args);
        } catch (RuntimeException ex) {
            throw new IllegalStateException("SQL-Fehler: " + ex.getMessage(), ex);
        }
    }

    @Override
    public int update(String sql, Object... args) {
        SQLiteStatement st = null;
        try {
            st = db.compileStatement(sql);
            bind(st, args);
            return st.executeUpdateDelete();
        } catch (RuntimeException ex) {
            throw new IllegalStateException("SQL-Fehler: " + ex.getMessage(), ex);
        } finally {
            if (st != null) {
                try { st.close(); } catch (Exception ignore) { }
            }
        }
    }

    @Override
    public List<Map<String, Object>> query(String sql, Object... args) {
        List<Map<String, Object>> rows = new ArrayList<Map<String, Object>>();
        Cursor c = null;
        try {
            c = db.rawQuery(sql, toStringArgs(args));
            String[] cols = c.getColumnNames();
            while (c.moveToNext()) {
                Map<String, Object> row = new LinkedHashMap<String, Object>();
                for (int i = 0; i < cols.length; i++) {
                    Object v;
                    switch (c.getType(i)) {
                        case Cursor.FIELD_TYPE_NULL:
                            v = null;
                            break;
                        case Cursor.FIELD_TYPE_INTEGER:
                            v = Long.valueOf(c.getLong(i));
                            break;
                        case Cursor.FIELD_TYPE_FLOAT:
                            v = Double.valueOf(c.getDouble(i));
                            break;
                        case Cursor.FIELD_TYPE_BLOB:
                            v = c.getBlob(i);
                            break;
                        default:
                            v = c.getString(i);
                            break;
                    }
                    row.put(cols[i], v);
                }
                rows.add(row);
            }
        } catch (RuntimeException ex) {
            throw new IllegalStateException("SQL-Fehler: " + ex.getMessage(), ex);
        } finally {
            if (c != null) {
                try { c.close(); } catch (Exception ignore) { }
            }
        }
        return rows;
    }

    @Override
    public void begin() {
        if (inTransaction) return;
        db.beginTransaction();
        inTransaction = true;
    }

    @Override
    public void commit() {
        if (!inTransaction) return;
        inTransaction = false;
        try {
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
    }

    @Override
    public void rollback() {
        if (!inTransaction) return;
        inTransaction = false;
        try {
            db.endTransaction();
        } catch (RuntimeException ignore) { }
    }

    @Override
    public void close() {
        try { db.close(); } catch (Exception ignore) { }
    }

    private static void bind(SQLiteStatement st, Object[] args) {
        if (args == null) return;
        for (int i = 0; i < args.length; i++) {
            Object a = args[i];
            int idx = i + 1;
            if (a == null) st.bindNull(idx);
            else if (a instanceof String) st.bindString(idx, (String) a);
            else if (a instanceof Long || a instanceof Integer || a instanceof Short || a instanceof Byte) st.bindLong(idx, ((Number) a).longValue());
            else if (a instanceof Double || a instanceof Float) st.bindDouble(idx, ((Number) a).doubleValue());
            else if (a instanceof Boolean) st.bindLong(idx, ((Boolean) a).booleanValue() ? 1L : 0L);
            else if (a instanceof byte[]) st.bindBlob(idx, (byte[]) a);
            else st.bindString(idx, String.valueOf(a));
        }
    }

    private static String[] toStringArgs(Object[] args) {
        if (args == null || args.length == 0) return null;
        String[] out = new String[args.length];
        for (int i = 0; i < args.length; i++) {
            Object a = args[i];
            if (a == null) out[i] = null;
            else if (a instanceof Boolean) out[i] = ((Boolean) a).booleanValue() ? "1" : "0";
            else out[i] = String.valueOf(a);
        }
        return out;
    }
}
