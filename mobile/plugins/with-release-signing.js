const { withAppBuildGradle } = require('expo/config-plugins')

const MARKER = '// @hatch-release-signing'

module.exports = function withReleaseSigning(config) {
  // EAS supplies its own signing configuration and remote keystore.
  if (process.env.EAS_BUILD === 'true') return config
  return withAppBuildGradle(config, (gradleConfig) => {
    if (gradleConfig.modResults.language !== 'groovy') throw new Error('Local release signing requires a Groovy app/build.gradle.')

    let source = gradleConfig.modResults.contents
    if (source.includes(MARKER)) return gradleConfig

    source = source.replace(
      'def projectRoot = rootDir.getAbsoluteFile().getParentFile().getAbsolutePath()',
      `def projectRoot = rootDir.getAbsoluteFile().getParentFile().getAbsolutePath()

${MARKER}
def keystoreProperties = new Properties()
def keystorePropertiesFile = rootProject.file("keystore.properties")
def isReleaseTask = gradle.startParameter.taskNames.any { it.toLowerCase().contains("release") }

if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(new FileInputStream(keystorePropertiesFile))
} else if (isReleaseTask) {
    throw new GradleException("Missing android/keystore.properties. Copy mobile/keystore.properties.example and supply the upload-key values locally.")
}`,
    )

    source = source.replace(
      /    signingConfigs \{\r?\n        debug \{([\s\S]*?)\r?\n        \}\r?\n    \}/,
      `    signingConfigs {
        debug {$1
        }
        if (keystorePropertiesFile.exists()) {
            release {
                storeFile rootProject.file(keystoreProperties['storeFile'])
                storePassword keystoreProperties['storePassword']
                keyAlias keystoreProperties['keyAlias']
                keyPassword keystoreProperties['keyPassword']
            }
        }
    }`,
    )

    source = source.replace(
      /            \/\/ Caution! In production, you need to generate your own keystore file\.\r?\n            \/\/ see https:\/\/reactnative\.dev\/docs\/signed-apk-android\.\r?\n            signingConfig signingConfigs\.debug/,
      '            signingConfig signingConfigs.findByName("release")',
    )

    if (!source.includes(MARKER) || !source.includes('signingConfig signingConfigs.findByName("release")') || !source.includes("storeFile rootProject.file(keystoreProperties['storeFile'])")) {
      throw new Error('Could not configure local release signing: the Android Gradle template has changed.')
    }
    gradleConfig.modResults.contents = source
    return gradleConfig
  })
}
