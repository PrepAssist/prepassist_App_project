import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity, Alert, TextInput } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import Feather from 'react-native-vector-icons/Feather';
import { auth, db } from '@/lib/firebase';
import { doc, deleteDoc, updateDoc } from 'firebase/firestore';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '@/contexts/AuthContext';
import { APP_VERSION } from '@/constants/version';

export default function AccountScreen() {
  const colors = useColors();
  const navigation = useNavigation<any>();
  const { signOut, profile, loading: authLoading } = useAuth();

  const loading = authLoading;

  const [isEditing, setIsEditing] = useState(false);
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
      setIsEditing(false);
    } catch (e: any) {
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
      'Are you sure you want to permanently delete your account?',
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
              if (error.code === 'auth/requires-recent-login') {
                 Alert.alert('Action Required', 'Please log out and log back in.');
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
        <Text style={[styles.title, { color: colors.foreground }]}>Account Security Array</Text>
        <TouchableOpacity
          onPress={() => {
            if (navigation?.canGoBack && navigation.canGoBack()) {
              navigation.goBack();
            } else {
              navigation.navigate('Tabs');
            }
          }}
          style={[styles.closeBtn, { backgroundColor: colors.card }]}
        >
          <Feather name="x" size={20} color={colors.foreground} />
        </TouchableOpacity>
      </View>
      <View style={styles.content}>

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={[styles.label, { color: colors.mutedForeground }]}>PERSONAL IDENTIFICATION</Text>
            {!isEditing ? (
              <TouchableOpacity onPress={() => setIsEditing(true)}>
                <Text style={{ fontSize: 12, color: colors.primary, fontFamily: 'Inter_700Bold' }}>Edit</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity onPress={handleSaveProfile} disabled={saving}>
                {saving ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : (
                  <Text style={{ fontSize: 12, color: '#10B981', fontFamily: 'Inter_700Bold' }}>Save</Text>
                )}
              </TouchableOpacity>
            )}
          </View>

          <View style={{ marginTop: 12, gap: 12 }}>
            <View>
              <Text style={{ fontSize: 10, color: colors.mutedForeground, marginBottom: 4 }}>Full Name</Text>
              {isEditing ? (
                <TextInput
                  style={[styles.input, { color: colors.foreground, borderColor: colors.border }]}
                  value={fullName}
                  onChangeText={setFullName}
                  placeholder="e.g. Shruti Sharma"
                  placeholderTextColor={colors.mutedForeground}
                />
              ) : (
                <Text style={[styles.value, { color: colors.foreground, marginTop: 0 }]}>{profile?.fullName || 'Not Provided'}</Text>
              )}
            </View>

            <View>
              <Text style={{ fontSize: 10, color: colors.mutedForeground, marginBottom: 4 }}>Phone Number</Text>
              {isEditing ? (
                <TextInput
                  style={[styles.input, { color: colors.foreground, borderColor: colors.border }]}
                  value={phoneNumber}
                  onChangeText={(text) => setPhoneNumber(text.replace(/\D/g, '').slice(0, 10))}
                  placeholder="9999999999"
                  keyboardType="numeric"
                  placeholderTextColor={colors.mutedForeground}
                />
              ) : (
                <Text style={[styles.value, { color: colors.foreground, marginTop: 0 }]}>{profile?.phoneNumber || 'Not Provided'}</Text>
              )}
            </View>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
           <Text style={[styles.label, { color: colors.mutedForeground }]}>VERIFIED EMAIL VECTOR</Text>
           <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
             <Feather name="mail" size={16} color="#10B981" />
             <Text style={[styles.value, { color: colors.foreground, marginTop: 0 }]}>{auth.currentUser?.email}</Text>
           </View>
        </View>

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
           <Text style={[styles.label, { color: colors.mutedForeground }]}>IDENTITY PROTECTION</Text>
           <Text style={[styles.desc, { color: colors.mutedForeground, marginTop: 4 }]}>
             Your password is encrypted deeply matching Firebase Auth core security hashes.
           </Text>
           <View style={[styles.lockedBtn, { backgroundColor: 'rgba(150,150,150,0.1)' }]}>
             <Feather name="lock" size={14} color={colors.mutedForeground} />
             <Text style={[styles.lockedText, { color: colors.mutedForeground }]}>LOCKED</Text>
           </View>
        </View>

        <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
           <Text style={[styles.label, { color: colors.mutedForeground }]}>SYSTEM VERSION</Text>
           <Text style={[styles.value, { color: colors.foreground, marginTop: 6, fontSize: 14 }]}>PrepAssist Release v{APP_VERSION}</Text>
        </View>

        <TouchableOpacity style={[styles.logoutBtn, { borderColor: '#EF4444' }]} onPress={handleLogout}>
          <Feather name="log-out" size={18} color="#EF4444" />
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>

        <TouchableOpacity style={[styles.logoutBtn, { borderColor: '#7F1D1D', backgroundColor: '#7F1D1D' + '20' }]} onPress={handleDeleteAccount}>
          <Feather name="trash-2" size={18} color="#7F1D1D" />
          <Text style={[styles.logoutText, { color: '#7F1D1D' }]}>Delete Account</Text>
        </TouchableOpacity>

      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { padding: 20, borderBottomWidth: 1, borderBottomColor: 'rgba(150,150,150,0.1)', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 24, fontFamily: 'Inter_900Black' },
  closeBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  content: { flex: 1, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 20, gap: 16 },
  card: { padding: 20, borderRadius: 24, borderWidth: 1 },
  label: { fontSize: 10, letterSpacing: 1, fontFamily: 'Inter_700Bold' },
  value: { fontSize: 16, marginTop: 8, fontFamily: 'Inter_500Medium' },
  input: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: 'Inter_500Medium',
  },
  desc: { fontSize: 13, fontFamily: 'Inter_400Regular' },
  lockedBtn: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, marginTop: 12, gap: 6 },
  lockedText: { fontSize: 12, letterSpacing: 0.5, fontFamily: 'Inter_700Bold' },
  logoutBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 12, padding: 16, borderRadius: 16, borderWidth: 1, backgroundColor: 'rgba(239, 68, 68, 0.05)' },
  logoutText: { fontSize: 16, color: '#EF4444', fontFamily: 'Inter_700Bold' },
});
