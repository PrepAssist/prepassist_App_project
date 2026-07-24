import React, { useEffect, useState, useMemo } from "react";
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Feather from 'react-native-vector-icons/Feather';
import { useNavigation } from '@react-navigation/native';
import { useColors } from "@/hooks/useColors";
import ReactNativeHapticFeedback from "react-native-haptic-feedback";
const Haptics = { impactAsync: () => ReactNativeHapticFeedback.trigger("impactLight"), notificationAsync: () => ReactNativeHapticFeedback.trigger("notificationSuccess"), selectionAsync: () => ReactNativeHapticFeedback.trigger("selection") };
import { doc, onSnapshot, query, collection, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { useApp } from "@/contexts/AppContext";

export default function VaultMenuScreen() {
  const colors = useColors();
  const navigation = useNavigation<any>();
  const { user, profile } = useAuth();
  const { customSubjects, optionalSubject } = useApp();
  const [unreadNotesMap, setUnreadNotesMap] = useState<any[]>([]);

  useEffect(() => {
     if (!user?.uid) return;
     const q = query(collection(db, "cloud_notes"), where("userId", "==", user.uid), where("isStaged", "==", false), where("hasUpdates", "==", true));
     const unsub = onSnapshot(q, (snap) => {
         const arr: any[] = [];
         snap.forEach(d => arr.push(d.data()));
         setUnreadNotesMap(arr);
     });
     return () => unsub();
  }, [user?.uid]);

  const notesTrackerBadge = useMemo(() => {
     let count = 0;
     const coreSubjects = ["Polity", "History", "Geography", "Economy", "Environment", "Art & Culture", "Science & Tech"];
     const validSubjects = [...coreSubjects, ...(customSubjects || []), optionalSubject].filter(Boolean);

     unreadNotesMap.forEach(n => {
        if (!validSubjects.includes(n.subject)) return;
        count += 1;
     });
     return count;
  }, [unreadNotesMap, customSubjects, optionalSubject]);

  const handleAction = (route: string) => {
    Haptics.impactAsync();
    navigation.navigate(route as any);
  };

  const SectionHeader = ({ title }: { title: string }) => (
    <Text style={[styles.sectionHeader, { color: colors.mutedForeground }]}>{title}</Text>
  );

  const ListItem = ({ icon, title, subtitle, route, badgeCount }: any) => (
    <TouchableOpacity 
      style={[
        styles.listItem, 
        { 
          backgroundColor: colors.card, 
          borderColor: colors.border 
        }
      ]} 
      onPress={() => handleAction(route)}
    >
      <View style={[
        styles.iconWrap, 
        { backgroundColor: colors.background }
      ]}>
        <Feather name={icon} size={20} color={colors.primary} />
      </View>
      <View style={styles.listTextWrap}>
        <Text style={[
          styles.listTitle, 
          { color: colors.foreground }
        ]}>{title}</Text>
        {subtitle && <Text style={[styles.listSubtitle, { color: colors.mutedForeground }]}>{subtitle}</Text>}
      </View>
      {badgeCount > 0 && (
         <View style={{ backgroundColor: '#f43f5e', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 12, marginRight: 12 }}>
            <Text style={{ color: '#fff', fontSize: 10, fontWeight: 'bold' }}>{badgeCount}</Text>
         </View>
      )}
      <Feather name="chevron-right" size={20} color={colors.mutedForeground} />
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={["top"]}>
      <View style={styles.header}>
        <Text style={[styles.headerTitle, { color: colors.foreground }]}>Menu</Text>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        
        <SectionHeader title="ADVANCED SUBSYSTEMS" />
        <ListItem icon="pen-tool" title="Mains Answer Bank" subtitle="Descriptive question repository" route="MainsBank" />
        <ListItem icon="edit-3" title="Mains Evaluation" subtitle="AI graded answer analysis" route="EvaluateMains" />
        <ListItem icon="globe" title="Current Affairs" subtitle="Daily news extraction" route="CurrentAffairs" />
        <ListItem icon="list" title="Prelims Unlimited Question Bank" subtitle="Comprehensive MCQ arrays" route="QuestionBank" />
        <ListItem icon="bookmark" title="Saved Articles" subtitle="Your bookmarked reads" route="Articles" />
        <ListItem icon="folder" title="Raw Notes" subtitle="Document repository" route="RawNotes" />
        <ListItem icon="cloud-lightning" title="RAG Notes AI" subtitle="Semantic search over notes" route="RagNotes" />
        <ListItem icon="share-2" title="AI Mindmaps" subtitle="Visual knowledge graphs" route="Mindmaps" />
        <ListItem icon="book-open" title="Notes Tracker" subtitle="Reading progress analytics" route="Notes" badgeCount={notesTrackerBadge} />
        <ListItem icon="database" title="Cloud Data Vault" subtitle="Secure encrypted storage" route="CloudVault" />

      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    paddingBottom: 8,
  },
  headerTitle: {
    fontSize: 32,
    fontFamily: "Inter_800ExtraBold",
    letterSpacing: -1,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 100,
  },
  sectionHeader: {
    fontSize: 11,
    fontFamily: "Inter_800ExtraBold",
    letterSpacing: 1.5,
    marginBottom: 16,
    marginLeft: 8,
  },
  listItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: 16,
    borderRadius: 20,
    borderWidth: 1,
    marginBottom: 12,
  },
  iconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginRight: 16,
  },
  listTextWrap: {
    flex: 1,
  },
  listTitle: {
    fontSize: 16,
    fontFamily: "Inter_700Bold",
  },
  listSubtitle: {
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    marginTop: 2,
  },
});
