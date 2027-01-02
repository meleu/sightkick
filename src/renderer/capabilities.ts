/**
 * Which features the version of SightKick being run has. What each
 * version shows is decided here, not by checking the platform.
 */
export interface Capabilities {
  /** Perform mode, and so the choice between it and Practice mode. */
  performMode: boolean;
  highScores: boolean;
  /** Choosing and mapping an input device: a MIDI kit or the keyboard. */
  inputSettings: boolean;
  stemSplitting: boolean;
  pdfExport: boolean;
  appUpdates: boolean;
  /** Editing Measures in Practice mode. */
  editing: boolean;
  /** Songs live in a folder that the drummer chooses, rescans and opens. */
  songFolders: boolean;
  /** Freeing up space by removing a Song's download from the Library. */
  removeDownloads: boolean;
  /** Exporting Player data to a file, as a backup or to move it, and importing it. */
  playerDataFiles: boolean;
  /** The sheet music fits the width of the screen, instead of a fixed one. */
  fitToScreen: boolean;
  /** antd's menus, switches, buttons and so on move and fade as they change. */
  animatedControls: boolean;
}

export const DESKTOP_CAPABILITIES: Capabilities = {
  performMode: true,
  highScores: true,
  inputSettings: true,
  stemSplitting: true,
  pdfExport: true,
  appUpdates: true,
  editing: true,
  songFolders: true,
  removeDownloads: false,
  playerDataFiles: false,
  fitToScreen: false,
  animatedControls: true,
};

export const BROWSER_CAPABILITIES: Capabilities = {
  performMode: false,
  highScores: false,
  inputSettings: false,
  stemSplitting: false,
  pdfExport: false,
  appUpdates: false,
  editing: true,
  songFolders: false,
  removeDownloads: true,
  playerDataFiles: true,
  fitToScreen: true,
  animatedControls: false,
};
