# Independent SDK0.5.0 compatibility fixture

Measured before editing the SDK1 candidate, using Video source
`f7bf128d7588da75b8aab2ccde01ab385d63aa10`, historical SDK0.5.0 source
`b9dc2e9d0fb7a8466f5ffbb52efebfa6b2f8e259:sdk-public`, and the application's
original hash-locked public dependencies (including Pydantic2.13.5).
Neither Core nor the owner was installed in the measurement environment.

The original SDK is also available anonymously as the
[SDK0.5.0 wheel in the issued Store runtime](https://skulkapps.foxlight.ai/releases/foxlight.video-studio/39730291711/macos-arm64/skulk_capability_sdk-0.5.0-py3-none-any.whl).
Its SHA256 is
`e7f7e443db7dffcde71e90e2dfae3556d94dc4755832ea9c74cf723d9dac3f57`.
All nine public source members match the historical authoring snapshot
byte-for-byte. The recorded source identity is audit provenance; reproducing
the old authoring contract requires no private repository access.

The JSON's original SHA256 is
`9be1bd71e4f0cc3faf27f307f6cff398ca3e217269566a1ade64b80b17c577bf`.
It records the complete manifest, six descriptor identities and settings defaults.
The SDK1 regression allows only the advancing application version and explicit
coordinated host floor. These contracts retain their actual legacy protocol and
16-character revisions; this fixture does not declare a portable native adapter.
Do not regenerate the expected values using the new SDK under test.
