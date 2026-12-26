package com.kalender.core;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Kleine, abhaengigkeitsfreie JSON-Bibliothek (Parser + Serialisierer).
 *
 * Bewusst ohne externe Bibliothek, damit derselbe Code unveraendert auf Android
 * (WebView-Bridge) und auf dem Desktop (JVM-Tests, Testserver) laeuft.
 * Keine Java-9+-APIs verwenden (Android minSdk 26, Java-8-Sprachlevel).
 */
public final class Json {

    private static final int MAX_DEPTH = 64;

    private Json() {
    }

    public static final class ParseException extends RuntimeException {
        public ParseException(String message) {
            super(message);
        }
    }

    // ------------------------------------------------------------------ Parser

    public static Object parse(String text) {
        if (text == null) {
            throw new ParseException("Leerer JSON-Text");
        }
        Parser p = new Parser(text);
        p.skipWs();
        Object value = p.readValue(0);
        p.skipWs();
        if (!p.atEnd()) {
            throw new ParseException("Unerwartete Zeichen nach dem JSON-Objekt");
        }
        return value;
    }

    @SuppressWarnings("unchecked")
    public static Map<String, Object> parseObject(String text) {
        Object value = parse(text);
        if (!(value instanceof Map)) {
            throw new ParseException("JSON-Objekt erwartet");
        }
        return (Map<String, Object>) value;
    }

    private static final class Parser {
        private final String s;
        private int i;

        Parser(String s) {
            this.s = s;
        }

        boolean atEnd() {
            return i >= s.length();
        }

        void skipWs() {
            while (i < s.length()) {
                char c = s.charAt(i);
                if (c == ' ' || c == '\t' || c == '\n' || c == '\r') {
                    i++;
                } else {
                    break;
                }
            }
        }

        Object readValue(int depth) {
            if (depth > MAX_DEPTH) {
                throw new ParseException("JSON ist zu tief verschachtelt");
            }
            skipWs();
            if (atEnd()) {
                throw new ParseException("Unerwartetes Ende der JSON-Daten");
            }
            char c = s.charAt(i);
            switch (c) {
                case '{':
                    return readObject(depth);
                case '[':
                    return readArray(depth);
                case '"':
                    return readString();
                case 't':
                    expectWord("true");
                    return Boolean.TRUE;
                case 'f':
                    expectWord("false");
                    return Boolean.FALSE;
                case 'n':
                    expectWord("null");
                    return null;
                default:
                    if (c == '-' || (c >= '0' && c <= '9')) {
                        return readNumber();
                    }
                    throw new ParseException("Ungueltiges Zeichen an Position " + i);
            }
        }

        void expectWord(String word) {
            if (!s.startsWith(word, i)) {
                throw new ParseException("Ungueltiger JSON-Literal an Position " + i);
            }
            i += word.length();
        }

        Map<String, Object> readObject(int depth) {
            Map<String, Object> map = new LinkedHashMap<String, Object>();
            i++; // {
            skipWs();
            if (i < s.length() && s.charAt(i) == '}') {
                i++;
                return map;
            }
            while (true) {
                skipWs();
                if (i >= s.length() || s.charAt(i) != '"') {
                    throw new ParseException("Schluesselname (String) erwartet an Position " + i);
                }
                String key = readString();
                skipWs();
                if (i >= s.length() || s.charAt(i) != ':') {
                    throw new ParseException("':' erwartet an Position " + i);
                }
                i++;
                Object val = readValue(depth + 1);
                map.put(key, val);
                skipWs();
                if (i >= s.length()) {
                    throw new ParseException("Objekt nicht abgeschlossen");
                }
                char c = s.charAt(i);
                if (c == ',') {
                    i++;
                } else if (c == '}') {
                    i++;
                    return map;
                } else {
                    throw new ParseException("',' oder '}' erwartet an Position " + i);
                }
            }
        }

        List<Object> readArray(int depth) {
            List<Object> list = new ArrayList<Object>();
            i++; // [
            skipWs();
            if (i < s.length() && s.charAt(i) == ']') {
                i++;
                return list;
            }
            while (true) {
                list.add(readValue(depth + 1));
                skipWs();
                if (i >= s.length()) {
                    throw new ParseException("Array nicht abgeschlossen");
                }
                char c = s.charAt(i);
                if (c == ',') {
                    i++;
                } else if (c == ']') {
                    i++;
                    return list;
                } else {
                    throw new ParseException("',' oder ']' erwartet an Position " + i);
                }
            }
        }

        String readString() {
            StringBuilder sb = new StringBuilder();
            i++; // opening quote
            while (true) {
                if (i >= s.length()) {
                    throw new ParseException("String nicht abgeschlossen");
                }
                char c = s.charAt(i++);
                if (c == '"') {
                    return sb.toString();
                }
                if (c == '\\') {
                    if (i >= s.length()) {
                        throw new ParseException("Ungueltige Escape-Sequenz");
                    }
                    char e = s.charAt(i++);
                    switch (e) {
                        case '"': sb.append('"'); break;
                        case '\\': sb.append('\\'); break;
                        case '/': sb.append('/'); break;
                        case 'b': sb.append('\b'); break;
                        case 'f': sb.append('\f'); break;
                        case 'n': sb.append('\n'); break;
                        case 'r': sb.append('\r'); break;
                        case 't': sb.append('\t'); break;
                        case 'u':
                            if (i + 4 > s.length()) {
                                throw new ParseException("Unvollstaendige Unicode-Escape-Sequenz");
                            }
                            String hex = s.substring(i, i + 4);
                            try {
                                sb.append((char) Integer.parseInt(hex, 16));
                            } catch (NumberFormatException ex) {
                                throw new ParseException("Ungueltige Unicode-Escape-Sequenz");
                            }
                            i += 4;
                            break;
                        default:
                            throw new ParseException("Ungueltige Escape-Sequenz");
                    }
                } else if (c < 0x20) {
                    throw new ParseException("Steuerzeichen im String");
                } else {
                    sb.append(c);
                }
            }
        }

        Object readNumber() {
            int start = i;
            if (s.charAt(i) == '-') {
                i++;
            }
            while (i < s.length() && isDigit(s.charAt(i))) {
                i++;
            }
            boolean isFloat = false;
            if (i < s.length() && s.charAt(i) == '.') {
                isFloat = true;
                i++;
                while (i < s.length() && isDigit(s.charAt(i))) {
                    i++;
                }
            }
            if (i < s.length() && (s.charAt(i) == 'e' || s.charAt(i) == 'E')) {
                isFloat = true;
                i++;
                if (i < s.length() && (s.charAt(i) == '+' || s.charAt(i) == '-')) {
                    i++;
                }
                while (i < s.length() && isDigit(s.charAt(i))) {
                    i++;
                }
            }
            String num = s.substring(start, i);
            if (num.equals("-") || num.isEmpty()) {
                throw new ParseException("Ungueltige Zahl an Position " + start);
            }
            try {
                if (!isFloat) {
                    return Long.valueOf(Long.parseLong(num));
                }
                return Double.valueOf(Double.parseDouble(num));
            } catch (NumberFormatException ex) {
                throw new ParseException("Ungueltige Zahl: " + num);
            }
        }

        static boolean isDigit(char c) {
            return c >= '0' && c <= '9';
        }
    }

    // -------------------------------------------------------------- Serialisierer

    public static String stringify(Object value) {
        StringBuilder sb = new StringBuilder();
        writeValue(sb, value, false, 0);
        return sb.toString();
    }

    public static String pretty(Object value) {
        StringBuilder sb = new StringBuilder();
        writeValue(sb, value, true, 0);
        sb.append('\n');
        return sb.toString();
    }

    @SuppressWarnings("unchecked")
    private static void writeValue(StringBuilder sb, Object value, boolean pretty, int level) {
        if (value == null) {
            sb.append("null");
        } else if (value instanceof String) {
            writeString(sb, (String) value);
        } else if (value instanceof Boolean) {
            sb.append(value.toString());
        } else if (value instanceof Double || value instanceof Float) {
            double d = ((Number) value).doubleValue();
            if (Double.isNaN(d) || Double.isInfinite(d)) {
                sb.append("null");
            } else if (d == Math.rint(d) && Math.abs(d) < 1e15) {
                sb.append((long) d);
            } else {
                sb.append(Double.toString(d));
            }
        } else if (value instanceof Number) {
            sb.append(value.toString());
        } else if (value instanceof Map) {
            writeObject(sb, (Map<String, Object>) value, pretty, level);
        } else if (value instanceof Iterable) {
            writeArray(sb, (Iterable<Object>) value, pretty, level);
        } else if (value instanceof Object[]) {
            List<Object> list = new ArrayList<Object>();
            for (Object o : (Object[]) value) {
                list.add(o);
            }
            writeArray(sb, list, pretty, level);
        } else {
            writeString(sb, String.valueOf(value));
        }
    }

    private static void writeObject(StringBuilder sb, Map<String, Object> map, boolean pretty, int level) {
        if (map.isEmpty()) {
            sb.append("{}");
            return;
        }
        sb.append('{');
        boolean first = true;
        for (Map.Entry<String, Object> e : map.entrySet()) {
            if (!first) {
                sb.append(',');
            }
            first = false;
            if (pretty) {
                sb.append('\n');
                indent(sb, level + 1);
            }
            writeString(sb, String.valueOf(e.getKey()));
            sb.append(pretty ? ": " : ":");
            writeValue(sb, e.getValue(), pretty, level + 1);
        }
        if (pretty) {
            sb.append('\n');
            indent(sb, level);
        }
        sb.append('}');
    }

    private static void writeArray(StringBuilder sb, Iterable<Object> items, boolean pretty, int level) {
        if (!items.iterator().hasNext()) {
            sb.append("[]");
            return;
        }
        sb.append('[');
        boolean first = true;
        for (Object item : items) {
            if (!first) {
                sb.append(',');
            }
            first = false;
            if (pretty) {
                sb.append('\n');
                indent(sb, level + 1);
            }
            writeValue(sb, item, pretty, level + 1);
        }
        if (pretty) {
            sb.append('\n');
            indent(sb, level);
        }
        sb.append(']');
    }

    private static void indent(StringBuilder sb, int level) {
        for (int i = 0; i < level; i++) {
            sb.append("  ");
        }
    }

    private static void writeString(StringBuilder sb, String s) {
        sb.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"': sb.append("\\\""); break;
                case '\\': sb.append("\\\\"); break;
                case '\b': sb.append("\\b"); break;
                case '\f': sb.append("\\f"); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                default:
                    if (c < 0x20 || c == 0x2028 || c == 0x2029) {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
            }
        }
        sb.append('"');
    }

    // ------------------------------------------------------------------ Helfer

    public static Map<String, Object> obj(Object... keyValues) {
        Map<String, Object> m = new LinkedHashMap<String, Object>();
        for (int i = 0; i + 1 < keyValues.length; i += 2) {
            m.put(String.valueOf(keyValues[i]), keyValues[i + 1]);
        }
        return m;
    }

    public static String str(Map<String, Object> m, String key) {
        Object v = m.get(key);
        return v == null ? null : String.valueOf(v);
    }

    /** String-Feld, das auch Zahlen/Boolesches tolerant in Text wandelt; null bleibt null. */
    public static String text(Map<String, Object> m, String key) {
        Object v = m.get(key);
        if (v == null) {
            return null;
        }
        if (v instanceof String) {
            return (String) v;
        }
        if (v instanceof Boolean) {
            return ((Boolean) v) ? "true" : "false";
        }
        if (v instanceof Double) {
            double d = (Double) v;
            if (d == Math.rint(d)) {
                return String.valueOf((long) d);
            }
        }
        return String.valueOf(v);
    }

    public static boolean bool(Map<String, Object> m, String key, boolean def) {
        Object v = m.get(key);
        if (v == null) {
            return def;
        }
        if (v instanceof Boolean) {
            return (Boolean) v;
        }
        if (v instanceof Number) {
            return ((Number) v).doubleValue() != 0;
        }
        if (v instanceof String) {
            String s = ((String) v).trim().toLowerCase();
            return s.equals("true") || s.equals("1");
        }
        return def;
    }

    public static Double num(Map<String, Object> m, String key) {
        Object v = m.get(key);
        if (v instanceof Number) {
            return ((Number) v).doubleValue();
        }
        if (v instanceof String) {
            try {
                return Double.valueOf(((String) v).trim());
            } catch (NumberFormatException ex) {
                return null;
            }
        }
        return null;
    }

    public static long longVal(Object v) {
        if (v instanceof Number) {
            return ((Number) v).longValue();
        }
        if (v instanceof String) {
            try {
                return Long.parseLong(((String) v).trim());
            } catch (NumberFormatException ex) {
                return 0;
            }
        }
        return 0;
    }

    @SuppressWarnings("unchecked")
    public static Map<String, Object> asMap(Object v, String error) {
        if (!(v instanceof Map)) {
            throw new ApiException(error);
        }
        return (Map<String, Object>) v;
    }

    @SuppressWarnings("unchecked")
    public static List<Object> asList(Object v, String error) {
        if (!(v instanceof List)) {
            throw new ApiException(error);
        }
        return (List<Object>) v;
    }
}
