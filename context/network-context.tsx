import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import * as Network from 'expo-network';

type NetworkStatus = { isConnected: boolean | null; isInternetReachable: boolean | null; isOffline: boolean; refreshNetworkStatus: () => Promise<void> };
const NetworkContext = createContext<NetworkStatus | null>(null);
export function NetworkProvider({ children }: { children: React.ReactNode }) {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [reachable, setReachable] = useState<boolean | null>(null);
  const refreshNetworkStatus = useCallback(async () => {
    if (Platform.OS === 'web') {
      const online = typeof navigator === 'undefined' ? true : navigator.onLine;
      setConnected(online); setReachable(online); return;
    }
    try { const state = await Network.getNetworkStateAsync(); setConnected(state.isConnected ?? null); setReachable(state.isInternetReachable ?? null); }
    catch { setConnected(null); setReachable(null); }
  }, []);
  useEffect(() => {
    void refreshNetworkStatus();
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const online=()=>{setConnected(true);setReachable(true);}; const offline=()=>{setConnected(false);setReachable(false);};
      window.addEventListener('online',online); window.addEventListener('offline',offline);
      return ()=>{window.removeEventListener('online',online);window.removeEventListener('offline',offline);};
    }
    const subscription=Network.addNetworkStateListener(state=>{setConnected(state.isConnected??null);setReachable(state.isInternetReachable??null);});
    return ()=>subscription.remove();
  },[refreshNetworkStatus]);
  const value=useMemo(()=>({isConnected:connected,isInternetReachable:reachable,isOffline:connected===false||reachable===false,refreshNetworkStatus}),[connected,reachable,refreshNetworkStatus]);
  return <NetworkContext.Provider value={value}>{children}</NetworkContext.Provider>;
}
export function useNetworkStatus(){const value=useContext(NetworkContext);return value ?? { isConnected: null, isInternetReachable: null, isOffline: false, refreshNetworkStatus: async () => {} };}
