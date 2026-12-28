export const GUNPLAY_TUNING = {
  viewmodelScale: 0.38,
  cameraNearM: 0.04,
  muzzleFlashDurationS: 0.038,
  muzzleFlashAdsScale: 0.68,
  adsTracerConvergeBlend: 0.78,
  adsTracerDropOffset: 0.025,
  adsRecoilDamp: 0.58,
  camAdsRecoilDamp: 0.44,
  hitmarker: {
    body: { durationS: 0.12, color: '#ffffff', startScale: 1.08 },
    head: { durationS: 0.2, color: '#ffd54f', startScale: 1.32 },
    kill: { durationS: 0.23, color: '#ff4a3d', startScale: 1.42 },
  },
  knockbackStaggerScale: 0.06,
} as const;

export const AUDIO_TUNING = {
  defaultMasterVolume: 0.85,
  compressor: {
    threshold: -14,
    knee: 18,
    ratio: 6,
    attack: 0.003,
    release: 0.12,
  },
  cooldownS: {
    bodyHit: 0.032,
    headshot: 0.04,
    surfaceImpact: 0.045,
    turretShot: 0.055,
    zombieGroan: 0.16,
    reloadClick: 0.08,
  },
} as const;
