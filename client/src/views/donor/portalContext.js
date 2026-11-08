import { createContext, useContext } from 'react';
export const DonorPortalContext = createContext(null);
export const useDonorPortal = () => useContext(DonorPortalContext);
