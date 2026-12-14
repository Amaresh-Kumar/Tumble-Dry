import React, { useState } from 'react';
import {
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Location from 'expo-location';
import * as ImagePicker from 'expo-image-picker';
import { completeDeliveryTaskRemote, enqueueOfflineAction } from '../services/api';
import type { MobileLogisticsTask, MobileStaffProfile } from '../types';

interface DeliveryExecutiveScreenProps {
  profile: MobileStaffProfile;
  tasks: MobileLogisticsTask[];
  onRefresh: () => void;
  onQueueChanged: () => void;
}

export function DeliveryExecutiveScreen({
  profile,
  tasks,
  onRefresh,
  onQueueChanged,
}: DeliveryExecutiveScreenProps) {
  const [otpByTask, setOtpByTask] = useState<Record<string, string>>({});
  const [podUriByTask, setPodUriByTask] = useState<Record<string, string>>({});
  const [coordsText, setCoordsText] = useState<string>('GPS standby');

  const updateCurrentLocation = async () => {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Location Required', 'Allow location access to update live route coordinates.');
      return;
    }
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    setCoordsText(`${pos.coords.latitude.toFixed(5)}, ${pos.coords.longitude.toFixed(5)}`);
  };

  const captureProofPhoto = async (taskId: string) => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Camera Required', 'Camera access is needed to capture proof of delivery.');
      return;
    }
    const result = await ImagePicker.launchCameraAsync({
      quality: 0.6,
      allowsEditing: false,
    });
    if (!result.canceled && result.assets[0]?.uri) {
      setPodUriByTask((prev) => ({ ...prev, [taskId]: result.assets[0].uri }));
    }
  };

  const confirmOtpAndComplete = async (task: MobileLogisticsTask) => {
    const entered = (otpByTask[task.id] || '').trim();
    if (entered !== task.otpCode) {
      Alert.alert('OTP Mismatch', `Ask customer for the 4-digit OTP (${task.taskType} verification).`);
      return;
    }
    const proofNote = podUriByTask[task.id]
      ? `OTP verified + POD photo captured by ${profile.displayName}`
      : `OTP verified by ${profile.displayName} (${coordsText})`;
    try {
      await completeDeliveryTaskRemote({
        taskId: task.id,
        orderNumber: task.orderNumber,
        proofNote,
      });
      onRefresh();
      Alert.alert('Task Completed', `${task.taskType} for ${task.orderNumber} marked complete.`);
    } catch {
      await enqueueOfflineAction({
        type: 'DELIVERY_COMPLETE',
        payload: { taskId: task.id, orderNumber: task.orderNumber, proofNote },
      });
      onQueueChanged();
      Alert.alert('Saved Offline', 'Delivery completion queued and will sync when connectivity returns.');
    }
  };

  const openMapsNavigation = (address: string) => {
    const encoded = encodeURIComponent(address);
    Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encoded}`);
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.title}>Pickup & Delivery Run</Text>
          <Text style={styles.subtitle}>{coordsText}</Text>
        </View>
        <TouchableOpacity style={styles.gpsBtn} onPress={updateCurrentLocation}>
          <Text style={styles.gpsBtnText}>Ping GPS</Text>
        </TouchableOpacity>
      </View>

      {tasks.map((task) => (
        <View key={task.id} style={styles.taskCard}>
          <View style={styles.taskHeader}>
            <Text style={styles.taskType}>
              {task.taskType.toUpperCase()} • {task.orderNumber}
            </Text>
            <Text style={styles.taskStatus}>{task.status}</Text>
          </View>
          <Text style={styles.customerName}>{task.customerName}</Text>
          <Text style={styles.address}>{task.address}</Text>
          <Text style={styles.slot}>Slot: {task.timeSlot} • Phone: {task.customerPhone}</Text>

          <View style={styles.btnRow}>
            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={() => openMapsNavigation(task.address)}
            >
              <Text style={styles.secondaryBtnText}>Navigate</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={() => captureProofPhoto(task.id)}
            >
              <Text style={styles.secondaryBtnText}>
                {podUriByTask[task.id] ? 'POD Photo Attached' : 'Capture POD'}
              </Text>
            </TouchableOpacity>
          </View>

          {task.status !== 'Completed' && (
            <View style={styles.otpRow}>
              <TextInput
                style={styles.otpInput}
                keyboardType="number-pad"
                maxLength={6}
                placeholder="4-digit OTP"
                placeholderTextColor="#94A3B8"
                value={otpByTask[task.id] || ''}
                onChangeText={(val) => setOtpByTask((prev) => ({ ...prev, [task.id]: val }))}
              />
              <TouchableOpacity
                style={styles.completeBtn}
                onPress={() => confirmOtpAndComplete(task)}
              >
                <Text style={styles.completeBtnText}>Confirm & Close</Text>
              </TouchableOpacity>
            </View>
          )}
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
  subtitle: { fontSize: 12, color: '#64748B', marginTop: 2 },
  gpsBtn: {
    backgroundColor: '#0F172A',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 8,
  },
  gpsBtnText: { color: '#FFFFFF', fontWeight: '600', fontSize: 13 },
  taskCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 16,
    marginBottom: 12,
  },
  taskHeader: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  taskType: { fontSize: 12, fontWeight: '700', color: '#0D9488' },
  taskStatus: { fontSize: 12, fontWeight: '600', color: '#334155' },
  customerName: { fontSize: 16, fontWeight: '700', color: '#0F172A' },
  address: { fontSize: 13, color: '#475569', marginTop: 4 },
  slot: { fontSize: 12, color: '#64748B', marginTop: 6 },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  secondaryBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
  secondaryBtnText: { fontSize: 13, fontWeight: '600', color: '#0F172A' },
  otpRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  otpInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
  },
  completeBtn: {
    flex: 1.4,
    backgroundColor: '#0D9488',
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  completeBtnText: { color: '#FFFFFF', fontWeight: '600', fontSize: 13 },
});
