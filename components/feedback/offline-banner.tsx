import React from 'react';
import { Text } from '@/components/ui/app-text';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNetworkStatus } from '@/context/network-context';
import { useAppTheme } from '@/context/theme-context';

export function OfflineBanner(){
 const {isOffline,refreshNetworkStatus}=useNetworkStatus(); const {colorScheme}=useAppTheme(); const insets=useSafeAreaInsets();
 if(!isOffline)return null;
 return <View style={[styles.wrap,{paddingTop:Math.max(insets.top,8),backgroundColor:colorScheme==='dark'?'#5b3420':'#fff0d6'}]}><Text style={{color:colorScheme==='dark'?'#fff':'#542f00',flex:1}}>İnternet bağlantısı yok — Çevrimdışı mod</Text><Pressable onPress={()=>void refreshNetworkStatus()} accessibilityRole="button"><Text style={{fontWeight:'700',color:colorScheme==='dark'?'#fff':'#542f00'}}>Tekrar Dene</Text></Pressable></View>;
}
const styles=StyleSheet.create({wrap:{position:'absolute',top:0,left:0,right:0,zIndex:100,minHeight:44,paddingHorizontal:16,paddingBottom:8,flexDirection:'row',alignItems:'center',gap:12}});
