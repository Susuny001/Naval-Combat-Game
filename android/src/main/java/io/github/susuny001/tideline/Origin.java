package io.github.susuny001.tideline;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;

final class Origin {
    static final String BUNDLE_HOST = "appassets.androidplatform.net";
    static final String BUNDLE = "https://" + BUNDLE_HOST;
    static final String DEFAULT_SERVER = "https://haizhan.traesite.cn";

    static String preferredServer(String raw) {
        String saved = validatedServer(raw);
        return saved == null ? DEFAULT_SERVER : saved;
    }

    static String validatedServer(String raw) {
        if (raw == null) return null;
        String input = raw.trim();
        if (input.isEmpty() || input.length() > 255) return null;
        try {
            URI candidate = new URI(input);
            String host = candidate.getHost();
            if (host == null || candidate.getRawUserInfo() != null ||
                    candidate.getRawQuery() != null || candidate.getRawFragment() != null ||
                    candidate.getPort() == 0 || candidate.getPort() > 65535 ||
                    !secure(candidate.getScheme()) || BUNDLE_HOST.equalsIgnoreCase(host)) return null;
            String path = candidate.getRawPath();
            if (path != null && !path.isEmpty() && !"/".equals(path)) return null;
            return compose(host, candidate.getPort());
        } catch (URISyntaxException ignored) {
            return null;
        }
    }

    static boolean matches(String origin, String scheme, String host, int port) {
        return origin != null && secure(scheme) && host != null && origin.equals(compose(host, port));
    }

    private static boolean secure(String s) {
        return "https".equalsIgnoreCase(s);
    }

    private static String compose(String host, int port) {
        String name = host.toLowerCase(Locale.ROOT);
        if (name.contains(":") && !name.startsWith("[")) name = "[" + name + "]";
        return "https://" + name + (port == -1 || port == 443 ? "" : ":" + port);
    }

    private Origin() {}
}
