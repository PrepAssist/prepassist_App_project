import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity, Alert, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import Feather from 'react-native-vector-icons/Feather';
import { auth, db } from '@/lib/firebase';
import { doc, deleteDoc, updateDoc } from 'firebase/firestore';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '@/contexts/AuthContext';

export default function AccountScreen() {
  const colors = useColors();
  const navigation = useNavigation<any>();
  const { signOut, profile, user, loading: authLoading } = useAuth();

  const loading = authLoading;

  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [phoneNumber, setPhoneNumber] = useState(profile?.phoneNumber || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile) {
      setFullName(profile.fullName || '');
      setPhoneNumber(profile.phoneNumber || '');
    }
  }, [profile]);

  const handleSaveProfile = async () => {
    if (!fullName.trim() || phoneNumber.length < 10) {
      Alert.alert('Invalid Data', 'Full name and a 10-digit phone number are required.');
      return;
    }
    setSaving(true);
    try {
      if (auth.currentUser) {
        await updateDoc(doc(db, 'users', auth.currentUser.uid), {
          fullName: fullName.trim(),
          phoneNumber: phoneNumber.trim(),
        });
      }
      Alert.alert('Success', 'Profile updated.');
    } catch {
      Alert.alert('Error', 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut();
      navigation.replace('Login');
    } catch (error) {
      console.error('Logout failed:', error);
    }
  };

  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'Are you sure you want to permanently delete your account? This action cannot be undone and all your synced notes will be lost.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              if (auth.currentUser) {
                await deleteDoc(doc(db, 'users', auth.currentUser.uid));
                await auth.currentUser.delete();
                await signOut();
                navigation.replace('Login');
              }
            } catch (error: any) {
              console.error('Account deletion failed:', error);
              if (error.code === 'auth/requires-recent-login') {
                Alert.alert('Action Required', 'For security reasons, please log out and log back in before deleting your account.');
              } else {
                Alert.alert('Error', error.message);
              }
            }
          },
        },
      ]
    );
  };

  if (loading) {
    return (
      <View style={[styles.root, { backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center' }]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={{ color: colors.mutedForeground, marginTop: 16 }}>Decrypting Identity Vector...</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top']}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.foreground }]}>Account Settings</Text>
        <TouchableOpacity onPress={() => navigation.goBack()} style={[styles.closeBtn, { backgroundColor: colors.card }]}>
          <Feather name="x" size={20} color={colors.foreground} />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.content} contentContainerStyle={{ gap: 16 }}>
        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Text style={[styles.label, { color: colors.mutedForeground }]}>ACCOUNT INFORMATION</Text>
          <Text style={[styles.value, { color: colors.foreground }]}>{profile?.fullName || user?.email || 'User'}</Text>
          <Text style={[styles.desc, { color: colors.mutedForeground, marginTop: 4 }]}>{user?.email}</Text>
        </View>

        <TouchableOpacity onPress={handleSaveProfile} style={[styles.card, { backgroundColor: colors.primary, alignItems: 'center' }]} disabled={saving}>
          <Text style={{ color: '#fff', fontWeight: 'bold' }}>{saving ? 'Saving...' : 'Save Profile'}</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={handleLogout} style={styles.logoutBtn}>
          <Feather name="log-out" size={18} color="#EF4444" />
          <Text style={styles.logoutText}>Log Out</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={handleDeleteAccount} style={{ padding: 16, alignItems: 'center' }}>
          <Text style={{ color: '#EF4444', fontSize: 13 }}>Delete Account</Text>
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { padding: 20, borderBottomWidth: 1, borderBottomColor: 'rgba(150,150,150,0.1)', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 24 },
  closeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  content: { flex: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20, gap: 16 },
  card: { padding: 20, borderRadius: 24, borderWidth: 1 },
  label: { fontSize: 10, letterSpacing: 1 },
  value: { fontSize: 16, marginTop: 8 },
  desc: { fontSize: 13 },
  logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 12, padding: 16, borderRadius: 16, borderWidth: 1, backgroundColor: 'rgba(239, 68, 68, 0.05)' },
  logoutText: { fontSize: 16, color: '#EF4444' },
});
