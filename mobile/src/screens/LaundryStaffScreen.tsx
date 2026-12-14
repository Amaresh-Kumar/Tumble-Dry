import React, { useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { enqueueOfflineAction, updateOrderStageRemote } from '../services/api';
import type { MobileOrder, MobileStaffProfile } from '../types';

const PROCESSING_STAGES = [
  'Order Received',
  'Garments Counted',
  'Weight Recorded',
  'Garment Inspection',
  'Order Tagged',
  'Washing Pending',
  'Washing In Progress',
  'Drying In Progress',
  'Ironing / Finishing',
  'Quality Inspection',
  'Packaging',
  'Ready for Delivery / Collection',
];

interface LaundryStaffScreenProps {
  profile: MobileStaffProfile;
  orders: MobileOrder[];
  onRefresh: () => void;
  onQueueChanged: () => void;
}

export function LaundryStaffScreen({
  profile,
  orders,
  onRefresh,
  onQueueChanged,
}: LaundryStaffScreenProps) {
  const [permission, requestPermission] = useCameraPermissions();
  const [scannerOpen, setScannerOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<MobileOrder | null>(orders[0] || null);
  const [note, setNote] = useState('');

  const handleOpenScanner = async () => {
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        Alert.alert('Camera Permission', 'Camera access is required to scan order QR tags.');
        return;
      }
    }
    setScannerOpen(true);
  };

  const handleBarcodeScanned = ({ data }: { data: string }) => {
    setScannerOpen(false);
    const cleaned = data.trim().toUpperCase();
    const matched = orders.find(
      (o) => o.orderNumber.toUpperCase() === cleaned || cleaned.includes(o.orderNumber.toUpperCase())
    );
    if (matched) {
      setSelectedOrder(matched);
      Alert.alert('Order Matched', `${matched.orderNumber} (${matched.customerName}) loaded.`);
    } else {
      Alert.alert('Not Found', `No active order matched QR code "${data}".`);
    }
  };

  const advanceStage = async (order: MobileOrder) => {
    const idx = PROCESSING_STAGES.indexOf(order.stage);
    const nextStage = idx >= 0 && idx < PROCESSING_STAGES.length - 1 ? PROCESSING_STAGES[idx + 1] : 'Ready for Delivery / Collection';
    try {
      await updateOrderStageRemote({
        orderId: order.id,
        orderNumber: order.orderNumber,
        newStage: nextStage,
        note: note || `Updated on floor by ${profile.displayName}`,
        actorName: profile.displayName,
      });
      setNote('');
      onRefresh();
    } catch {
      await enqueueOfflineAction({
        type: 'STAGE_UPDATE',
        payload: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          newStage: nextStage,
          note: note || `Queued offline by ${profile.displayName}`,
        },
      });
      onQueueChanged();
      Alert.alert('Saved Offline', 'Network unavailable. Stage update queued for automatic sync.');
    }
  };

  const reportDamage = async (order: MobileOrder) => {
    if (!note.trim()) {
      Alert.alert('Details Required', 'Describe the garment stain or damage note before reporting.');
      return;
    }
    await enqueueOfflineAction({
      type: 'DAMAGE_REPORT',
      payload: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        note: note.trim(),
      },
    });
    setNote('');
    onQueueChanged();
    Alert.alert('Issue Logged', `Issue for ${order.orderNumber} queued for Branch Manager review.`);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.topBar}>
        <View>
          <Text style={styles.title}>Floor & QC Station</Text>
          <Text style={styles.subtitle}>{profile.role}</Text>
        </View>
        <TouchableOpacity style={styles.scanBtn} onPress={handleOpenScanner}>
          <Text style={styles.scanBtnText}>Scan QR Tag</Text>
        </TouchableOpacity>
      </View>

      {selectedOrder && (
        <View style={styles.activeCard}>
          <Text style={styles.activeLabel}>Selected Work Order</Text>
          <Text style={styles.activeOrderNum}>{selectedOrder.orderNumber}</Text>
          <Text style={styles.activeCustomer}>
            {selectedOrder.customerName} • {selectedOrder.garmentCount} garments • {selectedOrder.weightKg} kg
          </Text>
          <Text style={styles.activeStage}>Current Stage: {selectedOrder.stage}</Text>

          <TextInput
            style={styles.noteInput}
            placeholder="Cycle note, stain alert, or QC observation..."
            placeholderTextColor="#94A3B8"
            value={note}
            onChangeText={setNote}
          />

          <View style={styles.actionRow}>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => advanceStage(selectedOrder)}>
              <Text style={styles.primaryBtnText}>Advance Next Stage</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.warnBtn} onPress={() => reportDamage(selectedOrder)}>
              <Text style={styles.warnBtnText}>Flag Issue</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      <Text style={styles.sectionTitle}>Assigned Production Queue</Text>
      {orders.map((order) => (
        <TouchableOpacity
          key={order.id}
          style={[
            styles.queueItem,
            selectedOrder?.id === order.id && styles.queueItemSelected,
          ]}
          onPress={() => setSelectedOrder(order)}
        >
          <View>
            <Text style={styles.queueNum}>{order.orderNumber}</Text>
            <Text style={styles.queueMeta}>
              {order.customerName} • {order.garmentCount} pcs
            </Text>
          </View>
          <Text style={styles.queueStage}>{order.stage}</Text>
        </TouchableOpacity>
      ))}

      <Modal visible={scannerOpen} animationType="slide">
        <View style={styles.modalWrap}>
          <CameraView
            style={styles.camera}
            barcodeScannerSettings={{ barcodeTypes: ['qr', 'code128'] }}
            onBarcodeScanned={handleBarcodeScanned}
          />
          <TouchableOpacity style={styles.closeModalBtn} onPress={() => setScannerOpen(false)}>
            <Text style={styles.closeModalText}>Cancel Scan</Text>
          </TouchableOpacity>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  content: { padding: 16, paddingBottom: 40 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: { fontSize: 20, fontWeight: '700', color: '#0F172A' },
  subtitle: { fontSize: 13, color: '#64748B' },
  scanBtn: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
  },
  scanBtnText: { color: '#FFFFFF', fontWeight: '600', fontSize: 13 },
  activeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    padding: 16,
    marginBottom: 20,
  },
  activeLabel: { fontSize: 11, fontWeight: '700', color: '#0D9488', textTransform: 'uppercase' },
  activeOrderNum: { fontSize: 20, fontWeight: '700', color: '#0F172A', marginTop: 4 },
  activeCustomer: { fontSize: 13, color: '#475569', marginTop: 4 },
  activeStage: { fontSize: 14, fontWeight: '600', color: '#0D9488', marginTop: 8 },
  noteInput: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 12,
    fontSize: 14,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  actionRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  primaryBtn: {
    flex: 2,
    backgroundColor: '#0D9488',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '600', fontSize: 14 },
  warnBtn: {
    flex: 1,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  warnBtnText: { color: '#B91C1C', fontWeight: '600', fontSize: 14 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: '#0F172A', marginBottom: 10 },
  queueItem: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    marginBottom: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  queueItemSelected: { borderColor: '#0D9488', backgroundColor: '#F0FDFA' },
  queueNum: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
  queueMeta: { fontSize: 12, color: '#64748B', marginTop: 2 },
  queueStage: { fontSize: 12, fontWeight: '600', color: '#0D9488', maxWidth: '45%', textAlign: 'right' },
  modalWrap: { flex: 1, backgroundColor: '#000000' },
  camera: { flex: 1 },
  closeModalBtn: {
    position: 'absolute',
    bottom: 40,
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  closeModalText: { color: '#0F172A', fontWeight: '700', fontSize: 15 },
});
