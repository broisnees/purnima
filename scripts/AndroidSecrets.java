import java.nio.file.*;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.util.*;

class AndroidSecrets {
    static void upload(String name, String value) throws Exception {
        var process = new ProcessBuilder("gh", "secret", "set", name, "--repo", "panelab/purnima")
            .redirectError(ProcessBuilder.Redirect.INHERIT).start();
        try (var input = process.getOutputStream()) {
            input.write(value.getBytes(java.nio.charset.StandardCharsets.UTF_8));
        }
        if (process.waitFor() != 0) throw new IllegalStateException("Could not set " + name);
    }

    public static void main(String[] args) throws Exception {
        var home = Path.of(System.getProperty("user.home"), ".config", "purnima");
        var file = Path.of("android/keystore.properties");
        var props = new Properties();
        try (var input = Files.newInputStream(Files.exists(file) ? file : home.resolve("keystore.properties"))) {
            props.load(input);
        }
        var path = Path.of("android/app").resolve(props.getProperty("storeFile")).toRealPath();
        var alias = props.getProperty("keyAlias");
        var password = props.getProperty("storePassword");
        var keyPassword = props.getProperty("keyPassword");
        var store = KeyStore.getInstance(path.toFile(), password.toCharArray());
        if ("androiddebugkey".equalsIgnoreCase(alias) || !(store.getKey(alias, keyPassword.toCharArray()) instanceof PrivateKey))
            throw new IllegalArgumentException("Expected a private upload key");
        var encoder = Base64.getEncoder();
        upload("ANDROID_KEYSTORE_BASE64", encoder.encodeToString(Files.readAllBytes(path)));
        upload("ANDROID_STORE_PASSWORD", password);
        upload("ANDROID_KEY_ALIAS", alias);
        upload("ANDROID_KEY_PASSWORD", keyPassword);
        var play = home.resolve("play-service-account.json");
        if (Files.exists(play)) upload("PLAY_JSON_BASE64", encoder.encodeToString(Files.readAllBytes(play)));
        else System.out.println("Signing configured. Play JSON missing, skipped Play deployment credentials.");
    }
}
