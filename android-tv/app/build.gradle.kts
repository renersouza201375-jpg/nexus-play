import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Assinatura para a Google Play: crie android-tv/keystore.properties (não vai para o Git)
val keystoreProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}

android {
    namespace = "com.nexusplay.tv"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.nexusplay.tv"
        minSdk = 24          // Android 7.0+ (exigido pela biblioteca de faixa etária); Fire OS 6+
        targetSdk = 35
        versionCode = 6
        versionName = "1.0.5"
        // Site publicado: a TV recebe as atualizações na hora. Sem internet, usa a cópia embutida no APK.
        buildConfigField("String", "REMOTE_URL", "\"https://renersouza201375-jpg.github.io/nexus-play/\"")
    }

    signingConfigs {
        // Chave fixa para os APKs de teste: sem ela, cada build sairia com uma chave nova
        // e a TV recusaria atualizar ("conflito com um pacote já existente").
        // É só para testes; a versão da Google Play usa a chave de release (keystore.properties).
        getByName("debug") {
            storeFile = file("debug.keystore")
            storePassword = "android"
            keyAlias = "androiddebugkey"
            keyPassword = "android"
        }
        if (keystoreProps.isNotEmpty()) create("release") {
            storeFile = file(keystoreProps["storeFile"] as String)
            storePassword = keystoreProps["storePassword"] as String
            keyAlias = keystoreProps["keyAlias"] as String
            keyPassword = keystoreProps["keyPassword"] as String
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (keystoreProps.isNotEmpty()) signingConfig = signingConfigs.getByName("release")
        }
    }
    buildFeatures { buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
}

// Copia o app web (pasta raiz do projeto) para dentro do APK, sem testes nem o próprio projeto Android.
val copyWeb by tasks.registering(Copy::class) {
    from(rootProject.file("..")) {
        include("index.html", "manifest.webmanifest", "sw.js", "css/**", "js/**", "data/**", "icons/**", "media/**")
    }
    into(layout.projectDirectory.dir("src/main/assets/www"))
}
tasks.named("preBuild") { dependsOn(copyWeb) }

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.core:core-splashscreen:1.0.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.12.1")
    // Enviar para a TV (Google Cast). Só é usado no celular; na TV e em aparelhos sem Google Play fica desligado.
    implementation("com.google.android.gms:play-services-cast-framework:22.1.0")
    // Faixa etária da Google Play (ECA Digital). Versão conferida nas notas de versão oficiais (nov/2026).
    implementation("com.google.android.play:age-signals:0.0.6")
}
