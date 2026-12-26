import { createContext, useContext } from 'react';
import { Capabilities, DESKTOP_CAPABILITIES } from '../capabilities';

const CapabilitiesContext = createContext<Capabilities>(DESKTOP_CAPABILITIES);

export const CapabilitiesProvider = CapabilitiesContext.Provider;

export function useCapabilities(): Capabilities {
  return useContext(CapabilitiesContext);
}
