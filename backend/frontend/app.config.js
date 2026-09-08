// Dynamic Expo config. Everything static lives in app.json; this file exists for
// one thing only — the Android cleartext exemption, which MUST NOT be a constant.
//
// Android release builds set usesCleartextTraffic=false, so an APK pointed at a
// plain-http:// backend (the LAN testing path, DEPLOY_APP_GUIDE §3.3 Path A)
// can't reach it at all — and the failure looks like "the phone has no network",
// not like a config problem.
//
// The obvious fix is to hardcode `usesCleartextTraffic: true` in app.json. Don't:
// it silently rides along into the Play build and permanently weakens transport
// security for every user. Instead the exemption is derived from the API URL that
// is actually being baked into this build, so it switches itself ON for a
// LAN/http build and OFF for anything https — including every production build,
// where forgetting to remove it is exactly the mistake you'd never notice.
//
// EAS sets each profile's `env` block as real environment variables before
// evaluating this file, so `--profile lan` gets the exemption and `--profile
// production` cannot, whatever anyone forgets.
module.exports = ({ config }) => {
  const apiUrl = process.env.EXPO_PUBLIC_API_URL ?? '';
  const needsCleartext = apiUrl.startsWith('http://');

  if (needsCleartext) {
    config.plugins = [
      ...(config.plugins ?? []),
      ['expo-build-properties', { android: { usesCleartextTraffic: true } }],
    ];
    console.warn(
      `[app.config] Cleartext HTTP ENABLED for Android — EXPO_PUBLIC_API_URL is ${apiUrl}. ` +
        'Correct for LAN testing; never ship this to the Play Store.',
    );
  }

  return config;
};
