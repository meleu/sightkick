/**
 * Which features the version of SightKick being run has. Everything that
 * differs between versions is decided here, not by checking the platform.
 */
export interface Capabilities {
  /** Perform mode, and so the choice between it and Practice mode. */
  performMode: boolean;
  highScores: boolean;
  /** Choosing and mapping an input device, such as an electronic kit. */
  midiSettings: boolean;
  stemSplitting: boolean;
  pdfExport: boolean;
  appUpdates: boolean;
  /** Songs live in a folder that the drummer chooses, rescans and opens. */
  songFolders: boolean;
  downloads: boolean;
}

export const DESKTOP_CAPABILITIES: Capabilities = {
  performMode: true,
  highScores: true,
  midiSettings: true,
  stemSplitting: true,
  pdfExport: true,
  appUpdates: true,
  songFolders: true,
  downloads: true,
};

export const BROWSER_CAPABILITIES: Capabilities = {
  performMode: false,
  highScores: false,
  midiSettings: false,
  stemSplitting: false,
  pdfExport: false,
  appUpdates: false,
  songFolders: false,
  // Until the browser version can store Songs (issue #30).
  downloads: false,
};
