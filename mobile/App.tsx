import React, { useCallback, useEffect, useState } from 'react';
import { SafeAreaView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { LoginScreen } from './src/screens/LoginScreen';
import { ManagerDashboardScreen } from './src/screens/ManagerDashboardScreen';
import { LaundryStaffScreen } from './src/screens/LaundryStaffScreen';
import { DeliveryExecutiveScreen } from './src/screens/DeliveryExecutiveScreen';
import {
  fetchActiveOrders,
  fetchDeliveryTasks,
  flushOfflineQueue,
  getOfflineQueue,
  signOutStaff,
} from './src/services/api';
import type { MobileLogisticsTask, MobileOrder, MobileStaffProfile } from './src/types';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

type ActiveTab = 'dashboard' | 'plant' | 'delivery';

export default function App() {
  const [profile, setProfile] = useState<MobileStaffProfile | null>(null);
  const [tab, setTab] = useState<ActiveTab>('plant');
  const [orders, setOrders] = useState<MobileOrder[]>([]);
  const [tasks, setTasks] = useState<MobileLogisticsTask[]>([]);
  const [queuedCount, setQueuedCount] = useState(0);

  const refreshQueueCount = useCallback(async () => {
    const q = await getOfflineQueue();
    setQueuedCount(q.length);
  }, []);

  const refreshWorkspace = useCallback(async () => {
    if (!profile) return;
    try {
      const [ord, tsk] = await Promise.all([fetchActiveOrders(), fetchDeliveryTasks()]);
      setOrders(ord);
      setTasks(tsk);
      await flushOfflineQueue(profile.displayName);
      await refreshQueueCount();
    } catch {
      await refreshQueueCount();
    }
  }, [profile, refreshQueueCount]);

  useEffect(() => {
    Notifications.requestPermissionsAsync().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!profile) return;
    if (profile.role === 'Customer') {
      setTab('dashboard');
    } else {
      setTab('plant');
    }
    refreshWorkspace();
  }, [profile, refreshWorkspace]);

  if (!profile) {
    return (
      <SafeAreaView style={styles.safe}>
        <StatusBar style="dark" />
        <LoginScreen onSuccess={setProfile} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      <View style={styles.topHeader}>
        <View>
          <Text style={styles.brand}>TUMBLE DRY OPS</Text>
          <Text style={styles.meta}>
            {profile.displayName} • {queuedCount > 0 ? `${queuedCount} queued offline` : 'Live synced'}
          </Text>
        </View>
        <TouchableOpacity
          onPress={async () => {
            await signOutStaff();
            setProfile(null);
          }}
          style={styles.signOutBtn}
        >
          <Text style={styles.signOutText}>End Shift</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.body}>
        {tab === 'dashboard' && (
          <ManagerDashboardScreen
            profile={profile}
            orders={orders}
            tasks={tasks}
            onRefresh={refreshWorkspace}
          />
        )}
        {tab === 'plant' && (
          <LaundryStaffScreen
            profile={profile}
            orders={orders}
            onRefresh={refreshWorkspace}
            onQueueChanged={refreshQueueCount}
          />
        )}
        {tab === 'delivery' && (
          <DeliveryExecutiveScreen
            profile={profile}
            tasks={tasks}
            onRefresh={refreshWorkspace}
            onQueueChanged={refreshQueueCount}
          />
        )}
      </View>

      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tabItem, tab === 'dashboard' && styles.tabItemActive]}
          onPress={() => setTab('dashboard')}
        >
          <Text style={[styles.tabText, tab === 'dashboard' && styles.tabTextActive]}>
            Overview
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabItem, tab === 'plant' && styles.tabItemActive]}
          onPress={() => setTab('plant')}
        >
          <Text style={[styles.tabText, tab === 'plant' && styles.tabTextActive]}>
            Plant & QR
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabItem, tab === 'delivery' && styles.tabItemActive]}
          onPress={() => setTab('delivery')}
        >
          <Text style={[styles.tabText, tab === 'delivery' && styles.tabTextActive]}>
            Deliveries
          </Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#FFFFFF' },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  brand: { fontSize: 14, fontWeight: '800', color: '#0D9488', letterSpacing: 1 },
  meta: { fontSize: 12, color: '#64748B', marginTop: 2 },
  signOutBtn: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  signOutText: { fontSize: 12, fontWeight: '600', color: '#334155' },
  body: { flex: 1 },
  tabBar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  tabItem: {
    flex: 1,
    paddingVertical: 14,
    alignItems: 'center',
  },
  tabItemActive: {
    borderTopWidth: 2,
    borderTopColor: '#0D9488',
  },
  tabText: { fontSize: 13, fontWeight: '600', color: '#64748B' },
  tabTextActive: { color: '#0D9488' },
});
