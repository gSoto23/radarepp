import type { PlatformAccess } from '@radarepp/schema';
import { createContext, useContext } from 'react';

/** What the person who is looking may do. The server decides it again in each request. */
export const PlatformContext = createContext<PlatformAccess>('support');
export const usePlatformAccess = () => useContext(PlatformContext);
