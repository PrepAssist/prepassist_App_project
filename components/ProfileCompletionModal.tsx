import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
} from 'react-native';
import Feather from 'react-native-vector-icons/Feather';
import { db } from '@/lib/firebase';
import { doc, updateDoc } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';

interface ProfileCompletionModalProps {
  visible: boolean;
  onComplete: () => void;
}

export default function ProfileCompletionModal({ visible, onComplete }: ProfileCompletionModalProps) {
  const { user, profile } = useAuth();
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (visible && user) {
      if (profile?.fullName) {setFullName(profile.fullName);}
      else if (user.displayName) {setFullName(user.displayName);}
      else if (user.email) {setFullName(user.email.split('@')[0]);}

      if (profile?.phoneNumber) {setPhoneNumber(profile.phoneNumber);}
    }
  }, [visible, user, profile]);

  const handleSubmit = async () => {
    if (!fullName.trim()) {
      setError('Full Name is mandatory to identify you in the ecosystem.');
      return;
    }
    if (phoneNumber.length < 10) {
      setError('A valid 10-digit Phone Number is mandatory.');
      return;
    }

    setLoading(true);
    setError('');

    try {
      if (!user?.uid) {throw new Error('No user found.');}

      const ref = doc(db, 'users', user.uid);
      await updateDoc(ref, {
        fullName: fullName.trim(),
        phoneNumber: phoneNumber.trim(),
      });
      onComplete();
    } catch (err: any) {
      console.error('Failed to save profile details:', err);
      setError('Failed to update profile. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal visible={visible} transparent={true} animationType="fade">
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.overlay}
      >
        <View style={styles.card}>
          <View style={styles.badge}>
            <Feather name="alert-circle" size={12} color="#6366f1" />
            <Text style={styles.badgeText}>PROFILE CHECK</Text>
          </View>

          <Text style={styles.title}>Complete Your Identity</Text>
          <Text style={styles.subtitle}>
            To proceed in the ecosystem, please map out your core identification parameters.{' '}
            <Text style={{ color: 'rgba(255,255,255,0.8)', fontWeight: 'bold' }}>
              Both Full Name and Phone Number are mandatory.
            </Text>
          </Text>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Full Name *</Text>
            <View style={styles.inputWrapper}>
              <Feather name="user" size={16} color="rgba(255,255,255,0.3)" style={styles.icon} />
              <TextInput
                style={styles.input}
                value={fullName}
                onChangeText={setFullName}
                placeholder="e.g. Shruti Sharma"
                placeholderTextColor="rgba(255,255,255,0.3)"
                autoCapitalize="words"
              />
            </View>
          </View>

          <View style={styles.inputGroup}>
            <Text style={styles.label}>Phone Number *</Text>
            <View style={styles.inputWrapper}>
              <Feather name="phone" size={16} color="rgba(255,255,255,0.3)" style={styles.icon} />
              <TextInput
                style={styles.input}
                value={phoneNumber}
                onChangeText={(text) => setPhoneNumber(text.replace(/\D/g, '').slice(0, 10))}
                placeholder="9999999999"
                placeholderTextColor="rgba(255,255,255,0.3)"
                keyboardType="numeric"
                maxLength={10}
              />
            </View>
          </View>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          <TouchableOpacity
            style={[styles.button, (loading || !fullName.trim() || phoneNumber.length < 10) && styles.buttonDisabled]}
            onPress={handleSubmit}
            disabled={loading || !fullName.trim() || phoneNumber.length < 10}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Feather name="save" size={16} color="#fff" />
                <Text style={styles.buttonText}>Save Identity</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: '#020617',
    borderRadius: 32,
    padding: 32,
    width: '100%',
    maxWidth: 400,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 10,
  },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(99,102,241,0.1)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: 'flex-start',
    marginBottom: 24,
    borderWidth: 1,
    borderColor: 'rgba(99,102,241,0.2)',
    gap: 6,
  },
  badgeText: {
    color: '#6366f1',
    fontSize: 10,
    fontFamily: 'Inter_900Black',
    letterSpacing: 1.5,
  },
  title: {
    color: '#fff',
    fontSize: 28,
    fontFamily: 'Inter_900Black',
    marginBottom: 8,
    letterSpacing: -0.5,
  },
  subtitle: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 14,
    fontFamily: 'Inter_500Medium',
    marginBottom: 32,
    lineHeight: 22,
  },
  inputGroup: {
    marginBottom: 16,
  },
  label: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 10,
    fontFamily: 'Inter_900Black',
    textTransform: 'uppercase',
    letterSpacing: 1.5,
    marginBottom: 8,
    marginLeft: 4,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    borderRadius: 12,
    paddingHorizontal: 16,
  },
  icon: {
    marginRight: 12,
  },
  input: {
    flex: 1,
    color: '#fff',
    fontSize: 14,
    fontFamily: 'Inter_500Medium',
    paddingVertical: 16,
  },
  errorText: {
    color: '#fb7185',
    fontSize: 12,
    fontFamily: 'Inter_700Bold',
    textAlign: 'center',
    marginTop: 8,
  },
  button: {
    backgroundColor: '#4f46e5',
    borderRadius: 12,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 24,
  },
  buttonDisabled: {
    opacity: 0.5,
  },
  buttonText: {
    color: '#fff',
    fontSize: 14,
    fontFamily: 'Inter_700Bold',
  },
});
