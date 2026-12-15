package io.github.susuny001.tideline;

public final class OriginSelfTest {
    private static void check(boolean good) { if (!good) throw new AssertionError("Origin rule failed."); }
    public static void main(String[] args) {
        check("https://haizhan.traesite.cn".equals(Origin.DEFAULT_SERVER));
        check("https://haizhan.traesite.cn".equals(Origin.preferredServer(null)));
        check("https://haizhan.traesite.cn".equals(Origin.preferredServer("http://example.invalid")));
        check("https://game.example".equals(Origin.preferredServer(" HTTPS://Game.Example:443/ ")));
        check("https://game.example".equals(Origin.validatedServer(" HTTPS://Game.Example:443/ ")));
        check("https://game.example:8443".equals(Origin.validatedServer("https://game.example:8443/")));
        check("https://[::1]:8443".equals(Origin.validatedServer("https://[::1]:8443")));
        for (String s: new String[]{"", "http://game.example", "javascript:alert(1)", "game.example",
                "https://game.example/almost", "https://game.example?token=test",
                "https://game.example#anchor", "https://test@game.example",
                "https://game.example:65536", "https://game.example:0", Origin.BUNDLE})
            check(Origin.validatedServer(s) == null);
        check(Origin.matches("https://game.example", "https", "GAME.EXAMPLE", 443));
        check(!Origin.matches("https://game.example", "https", "other.game.example", 443));
        check(!Origin.matches("https://game.example", "http", "game.example", 443));
        check(!Origin.matches("https://game.example", "https", "game.example", 444));
        System.out.println("Android HTTPS origin rules passed.");
    }
}
