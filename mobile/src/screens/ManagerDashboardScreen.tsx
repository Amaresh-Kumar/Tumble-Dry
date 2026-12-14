import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import type { MobileLogisticsTask, MobileOrder, MobileStaffProfile } from '../types';

interface ManagerDashboardScreenProps {
  profile: MobileStaffProfile;
  orders: MobileOrder[];
  tasks: MobileLogisticsTask[];
  onRefresh: () => void;
}

export function ManagerDashboardScreen({
  profile,
  orders,
  tasks,
  onRefresh,
}: ManagerDashboardScreenProps) {
  const totalRevenue = orders.reduce((sum, o) => sum + (o.totalAmount || 0), 0);
  const pendingCount = orders.filter((o) => o.stage !== 'Completed' && o.stage !== 'Delivered').length;
  const qcCount = orders.filter((o) => o.stage === 'Quality Inspection').length;
  const activeDeliveries = tasks.filter((t) => t.status !== 'Completed').length;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.title}>Branch Executive Overview</Text>
          <Text style={styles.subtitle}>
            {profile.displayName} • {profile.role}
          </Text>
        </View>
        <TouchableOpacity style={styles.refreshBtn} onPress={onRefresh}>
          <Text style={styles.refreshText}>Sync</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.kpiGrid}>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Live Order Value</Text>
          <Text style={styles.kpiValue}>₹{totalRevenue.toLocaleString('en-IN')}</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>In-Plant Active</Text>
          <Text style={styles.kpiValue}>{pendingCount}</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>QC Approvals Needed</Text>
          <Text style={styles.kpiValue}>{qcCount}</Text>
        </View>
        <View style={styles.kpiCard}>
          <Text style={styles.kpiLabel}>Pending Stops</Text>
          <Text style={styles.kpiValue}>{activeDeliveries}</Text>
        </View>
      </View>

      <Text style={styles.sectionTitle}>Recent Orders</Text>
      {orders.slice(0, 12).map((order) => (
        <View key={order.id} style={styles.orderRow}>
          <View style={styles.orderLeft}>
            <Text style={styles.orderNum}>{order.orderNumber}</Text>
            <Text style={styles.orderCustomer}>
              {order.customerName} • {order.garmentCount} pcs ({order.weightKg} kg)
            </Text>
            <Text style={styles.orderStage}>{order.stage}</Text>
          </View>
          <View style={styles.orderRight}>
            <Text style={styles.orderAmt}>₹{order.totalAmount}</Text>
            <Text style={styles.orderPriority}>{order.priority}</Text>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16, paddingBottom: 40 },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: { fontSize: 20, fontWeight: '700', color: '#0F172A' },
  subtitle: { fontSize: 13, color: '#64748B', marginTop: 2 },
  refreshBtn: {
    backgroundColor: '#0D9488',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  refreshText: { color: '#FFFFFF', fontWeight: '600', fontSize: 13 },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 20,
  },
  kpiCard: {
    width: '48%',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
  },
  kpiLabel: { fontSize: 12, color: '#64748B', fontWeight: '500' },
  kpiValue: { fontSize: 20, fontWeight: '700', color: '#0F172A', marginTop: 6 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A', marginBottom: 10 },
  orderRow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    marginBottom: 10,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  orderLeft: { flex: 1, paddingRight: 10 },
  orderRight: { alignItems: 'flex-end', justifyContent: 'center' },
  orderNum: { fontSize: 14, fontWeight: '700', color: '#0D9488' },
  orderCustomer: { fontSize: 13, color: '#334155', marginTop: 3 },
  orderStage: { fontSize: 12, color: '#64748B', marginTop: 4 },
  orderAmt: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  orderPriority: { fontSize: 11, color: '#475569', marginTop: 4 },
});
