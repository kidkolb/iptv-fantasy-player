// electron-builder settings for the Microsoft Store package. Microsoft signs it after certification.
const store = require('./store.json');

module.exports = {
  extends: 'electron-builder.yml',
  directories: { output: 'release/store' },
  win: { target: [{ target: 'appx', arch: ['x64'] }] },
  appx: {
    artifactName: 'Microsoft-Store-upload-${version}.${ext}',
    applicationId: 'IPTVPlayer',
    displayName: store.name,
    // Stand-ins let the package be built and tested before the name is reserved in Partner Center.
    identityName: store.identityName || 'IPTVPlayer.NotReservedYet',
    publisher: store.publisher || 'CN=NotReservedYet',
    publisherDisplayName: store.publisherDisplayName || 'Not reserved yet',
    backgroundColor: 'transparent',
    languages: ['en-US'],
    minVersion: '10.0.17763.0',
    maxVersionTested: '10.0.26100.0',
  },
};
