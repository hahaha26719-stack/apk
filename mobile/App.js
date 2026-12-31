import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Alert,
  Modal,
  NativeModules,
  Platform,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { WebView } from "react-native-webview";
import AsyncStorage from "@react-native-async-storage/async-storage";

import { api } from "./src/api";
import { BRAND } from "./src/config";

const LOGO = require("./assets/logo.png");
const LAST_ID_KEY = "ohr_last_student_id";

export default function App() {
  const [studentId, setStudentId] = useState("");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState(null); // StudentStatus
  const [result, setResult] = useState(null); // last CheckResponse
  const [error, setError] = useState("");
  const [donationUrl, setDonationUrl] = useState("");
  const [showDonate, setShowDonate] = useState(false);
  const [welcome, setWelcome] = useState(null); // { name, today } after a sign-in

  // Kiosk runs full screen, where Android doesn't resize the app for the keyboard.
  // Track the keyboard height so the sign-in card can sit just above it.
  const [kbHeight, setKbHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (e) => setKbHeight(e.endCoordinates?.height || 0));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKbHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const kbOpen = kbHeight > 0;

  // The welcome screen closes by itself after 5 seconds, or on tap.
  useEffect(() => {
    if (!welcome) return;
    const t = setTimeout(() => setWelcome(null), 5000);
    return () => clearTimeout(t);
  }, [welcome]);

  // Hidden admin menu: tap the logo 7 times within 4 seconds.
  const taps = useRef([]);
  const [adminStep, setAdminStep] = useState(null); // null | "login" | "menu"
  const [adminUser, setAdminUser] = useState("");
  const [adminPass, setAdminPass] = useState("");
  const [adminError, setAdminError] = useState("");
  const [adminBusy, setAdminBusy] = useState(false);

  // Restore the last-used student ID so students don't retype it.
  useEffect(() => {
    AsyncStorage.getItem(LAST_ID_KEY).then((v) => {
      if (v) {
        setStudentId(v);
        lookup(v);
      }
    });
  }, []);

  // Donation link comes from the server so it can change without rebuilding the app.
  useEffect(() => {
    api.info().then((i) => setDonationUrl(i.donation_url || "")).catch(() => {});
  }, []);

  // Kiosk: return to the sign-in screen after 3 minutes of no page activity.
  const [donateNav, setDonateNav] = useState(0);
  useEffect(() => {
    if (!showDonate) return;
    const t = setTimeout(() => setShowDonate(false), 180000);
    return () => clearTimeout(t);
  }, [showDonate, donateNav]);

  // Used only if the server doesn't send the day (older server versions).
  function localToday() {
    const wd = new Date().toLocaleDateString("en-US", { weekday: "long" });
    const day_greeting =
      wd === "Saturday" ? "Good Shabbos!" : wd === "Friday" ? "Happy Friday! Good Shabbos!" : `Happy ${wd}!`;
    return { weekday: wd, day_greeting, hebrew_date: "", holiday: null };
  }

  function onLogoTap() {
    const now = Date.now();
    taps.current = [...taps.current.filter((t) => now - t < 4000), now];
    if (taps.current.length >= 7) {
      taps.current = [];
      setAdminUser("");
      setAdminPass("");
      setAdminError("");
      setAdminStep("login");
    }
  }

  function closeAdmin() {
    setAdminStep(null);
    setAdminPass("");
    setAdminError("");
  }

  async function adminSubmit() {
    setAdminBusy(true);
    setAdminError("");
    try {
      await api.adminLogin(adminUser.trim(), adminPass);
      setAdminPass("");
      setAdminStep("menu");
    } catch (e) {
      setAdminError(e.message);
    } finally {
      setAdminBusy(false);
    }
  }

  async function kioskAction(kind) {
    const k = NativeModules.OhrKiosk;
    if (!k) {
      setAdminError("Kiosk controls are not available in this build.");
      return;
    }
    try {
      if (kind === "exit") await k.exitKiosk();
      else await k.removeDeviceOwner();
      closeAdmin();
      Alert.alert(
        "Kiosk unlocked",
        kind === "exit"
          ? "Kiosk mode is off until the tablet restarts."
          : "Device Owner removed. Kiosk mode is off for good and the app can be uninstalled."
      );
    } catch (e) {
      setAdminError(e.message);
    }
  }

  function confirmRemoveOwner() {
    Alert.alert(
      "Remove Device Owner?",
      "This turns kiosk mode off permanently. To lock the tablet again you must factory reset it and set Device Owner with adb.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Remove", style: "destructive", onPress: () => kioskAction("remove") },
      ]
    );
  }

  function clearMessages() {
    setError("");
    setResult(null);
  }

  async function lookup(id) {
    const sid = (id ?? studentId).trim();
    if (!sid) return;
    clearMessages();
    setLoading(true);
    try {
      const s = await api.status(sid);
      setStatus(s);
      await AsyncStorage.setItem(LAST_ID_KEY, sid);
    } catch (e) {
      setStatus(null);
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  async function doAction(kind) {
    const sid = studentId.trim();
    if (!sid) {
      setError("Please enter your Student ID.");
      return;
    }
    clearMessages();
    setLoading(true);
    try {
      let res;
      if (kind === "in") res = await api.checkIn(sid);
      else if (kind === "out") res = await api.checkOut(sid);
      else res = await api.check(sid); // toggle
      setResult(res);
      if (res.action === "in") {
        const first = res.first_name || (res.student_name || "").split(" ")[0];
        setWelcome({ name: first, today: res.today || localToday() });
      }
      setStatus({
        student_id: res.student_id,
        full_name: res.student_name,
        is_present: res.is_present,
        last_action: res.action,
        last_timestamp: res.timestamp,
      });
      await AsyncStorage.setItem(LAST_ID_KEY, sid);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  const present = status?.is_present;

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.row}>
          {/* Branded panel (left) */}
          <View style={styles.header}>
            <TouchableOpacity activeOpacity={1} onPress={onLogoTap}>
              <Image source={LOGO} style={styles.logo} resizeMode="contain" />
            </TouchableOpacity>
            <Text style={styles.he}>{BRAND.nameHe}</Text>
            <Text style={styles.school}>{BRAND.school}</Text>
            <Text style={styles.subtitle}>Student Sign In / Sign Out</Text>
            {donationUrl ? (
              <TouchableOpacity style={styles.donateBtn} onPress={() => setShowDonate(true)}>
                <Text style={styles.donateText}>Donate to {BRAND.nameEn}</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Sign in card (right) */}
          <View
            style={[
              styles.right,
              kbOpen && { justifyContent: "flex-end", paddingBottom: kbHeight },
            ]}
          >
          <View style={[styles.card, kbOpen && styles.cardCompact]}>
            <Text style={styles.label}>Student ID</Text>
            <TextInput
              style={styles.input}
              value={studentId}
              onChangeText={setStudentId}
              placeholder="e.g. 1001"
              placeholderTextColor="#9aa4b2"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="default"
              returnKeyType="search"
              onSubmitEditing={() => lookup()}
            />
            {/* Action buttons */}
            <View style={styles.actions}>
              <TouchableOpacity
                style={[styles.btn, { backgroundColor: BRAND.green }]}
                onPress={() => doAction("in")}
                disabled={loading}
              >
                <Text style={styles.btnText}>Sign In</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.btn, { backgroundColor: BRAND.red }]}
                onPress={() => doAction("out")}
                disabled={loading}
              >
                <Text style={styles.btnText}>Sign Out</Text>
              </TouchableOpacity>
            </View>

            {!kbOpen && (
              <>
              <TouchableOpacity style={[styles.lookupBtn, { marginTop: 14 }]} onPress={() => lookup()}>
                <Text style={styles.lookupText}>Check Status</Text>
              </TouchableOpacity>

              {status && (
                <View style={styles.statusBox}>
                  <Text style={styles.statusName}>{status.full_name}</Text>
                  <View
                    style={[
                      styles.statusPill,
                      { backgroundColor: present ? "#e3f6ea" : "#eef1f6" },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusPillText,
                        { color: present ? BRAND.green : "#6b7280" },
                      ]}
                    >
                      {present ? "● Currently Signed In" : "○ Currently Signed Out"}
                    </Text>
                  </View>
                </View>
              )}
              </>
            )}

            {loading && <ActivityIndicator color={BRAND.blue} style={{ marginTop: 16 }} />}


            {error ? (
              <View style={styles.resultErr}>
                <Text style={styles.errText}>{error}</Text>
              </View>
            ) : null}
          </View>

          {!kbOpen && (
            <Text style={styles.footer}>
              {BRAND.school} · {BRAND.nameHe}
            </Text>
          )}
          </View>
          </View>
        </ScrollView>

        <Modal visible={!!welcome} animationType="fade" onRequestClose={() => setWelcome(null)}>
          <TouchableOpacity activeOpacity={1} style={styles.welcome} onPress={() => setWelcome(null)}>
            <Image source={LOGO} style={styles.welcomeLogo} resizeMode="contain" />
            <Text style={styles.welcomeName}>Welcome, {welcome?.name}!</Text>
            {welcome?.today?.holiday ? (
              <View style={styles.welcomeHoliday}>
                <Text style={styles.welcomeHolidayText}>{welcome.today.holiday.greeting}</Text>
                <Text style={styles.welcomeHebrew}>{welcome.today.holiday.hebrew}</Text>
                {welcome.today.holiday.note ? (
                  <Text style={styles.welcomeNote}>{welcome.today.holiday.note}</Text>
                ) : null}
              </View>
            ) : null}
            <Text style={styles.welcomeDay}>{welcome?.today?.day_greeting}</Text>
            <Text style={styles.welcomeDate}>
              {welcome?.today?.weekday}
              {welcome?.today?.hebrew_date ? ` · ${welcome.today.hebrew_date}` : ""}
            </Text>
          </TouchableOpacity>
        </Modal>

        <Modal visible={adminStep !== null} transparent animationType="fade" onRequestClose={closeAdmin}>
          <View style={styles.adminBackdrop}>
            <View style={styles.adminCard}>
              <Text style={styles.adminTitle}>Admin</Text>
              {adminStep === "login" ? (
                <>
                  <Text style={styles.label}>Username</Text>
                  <TextInput
                    style={styles.input}
                    value={adminUser}
                    onChangeText={setAdminUser}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  <Text style={[styles.label, { marginTop: 12 }]}>Password</Text>
                  <TextInput
                    style={styles.input}
                    value={adminPass}
                    onChangeText={setAdminPass}
                    secureTextEntry
                    onSubmitEditing={adminSubmit}
                  />
                  <TouchableOpacity
                    style={[styles.btn, styles.adminBtn, { backgroundColor: BRAND.blue }]}
                    onPress={adminSubmit}
                    disabled={adminBusy}
                  >
                    <Text style={styles.btnText}>{adminBusy ? "Checking..." : "Log in"}</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <TouchableOpacity
                    style={[styles.btn, styles.adminBtn, { backgroundColor: BRAND.blue }]}
                    onPress={() => kioskAction("exit")}
                  >
                    <Text style={styles.btnText}>Exit kiosk (until restart)</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.btn, styles.adminBtn, { backgroundColor: BRAND.red }]}
                    onPress={confirmRemoveOwner}
                  >
                    <Text style={styles.btnText}>Remove Device Owner</Text>
                  </TouchableOpacity>
                </>
              )}
              {adminError ? <Text style={[styles.errText, { marginTop: 12 }]}>{adminError}</Text> : null}
              <TouchableOpacity style={styles.adminCancel} onPress={closeAdmin}>
                <Text style={styles.lookupText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        <Modal visible={showDonate} animationType="slide" onRequestClose={() => setShowDonate(false)}>
          <SafeAreaView style={{ flex: 1, backgroundColor: BRAND.navy }}>
            <View style={styles.webHeader}>
              <Text style={styles.webTitle}>{BRAND.school}</Text>
              <TouchableOpacity style={styles.webClose} onPress={() => setShowDonate(false)}>
                <Text style={styles.webCloseText}>Close</Text>
              </TouchableOpacity>
            </View>
            <WebView
              source={{ uri: donationUrl }}
              style={{ flex: 1 }}
              startInLoadingState
              onNavigationStateChange={() => setDonateNav((n) => n + 1)}
            />
          </SafeAreaView>
        </Modal>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BRAND.navy },
  scroll: { flexGrow: 1, backgroundColor: BRAND.bg },
  row: { flex: 1, flexDirection: "row" },
  right: { flex: 1.3, justifyContent: "center" },
  header: {
    flex: 1,
    backgroundColor: BRAND.navy,
    alignItems: "center",
    justifyContent: "flex-start",
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 24,
  },
  logo: {
    width: 150,
    height: 110,
    backgroundColor: "#fff",
    borderRadius: 14,
    padding: 6,
  },
  he: { color: BRAND.goldLight, fontSize: 18, marginTop: 10, fontWeight: "600" },
  school: { color: "#fff", fontSize: 22, fontWeight: "800", marginTop: 2 },
  subtitle: { color: "#cdd7e8", fontSize: 14, marginTop: 4 },
  cardCompact: { marginVertical: 8, paddingVertical: 14 },
  card: {
    backgroundColor: "#fff",
    margin: 18,
    borderRadius: 16,
    padding: 22,
    shadowColor: "#000",
    shadowOpacity: 0.08,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  label: { color: "#6b7280", fontSize: 13, marginBottom: 6, fontWeight: "600" },
  input: {
    borderWidth: 1,
    borderColor: "#e3e8f0",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 18,
    color: BRAND.navy,
  },
  lookupBtn: {
    marginTop: 10,
    alignSelf: "flex-start",
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: BRAND.blue,
  },
  lookupText: { color: BRAND.blue, fontWeight: "600", fontSize: 13 },
  statusBox: {
    marginTop: 18,
    alignItems: "center",
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: "#eef1f6",
  },
  statusName: { fontSize: 18, fontWeight: "700", color: BRAND.navy, marginBottom: 8 },
  statusPill: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 },
  statusPillText: { fontWeight: "700", fontSize: 13 },
  actions: { flexDirection: "row", gap: 12, marginTop: 16 },
  btn: {
    flex: 1,
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: "center",
  },
  btnText: { color: "#fff", fontSize: 17, fontWeight: "800" },
  resultOk: {
    marginTop: 18,
    backgroundColor: "#e3f6ea",
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "#b8e4c6",
  },
  resultTitle: { color: BRAND.green, fontWeight: "800", fontSize: 16 },
  resultMsg: { color: "#1f2937", marginTop: 4, fontSize: 15 },
  resultTime: { color: "#6b7280", marginTop: 4, fontSize: 12 },
  resultErr: {
    marginTop: 18,
    backgroundColor: "#fdecec",
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: "#f3c0c0",
  },
  errText: { color: BRAND.red, fontWeight: "600" },
  donateBtn: {
    marginTop: 22,
    alignSelf: "stretch",
    marginHorizontal: 12,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: "center",
    backgroundColor: BRAND.gold,
  },
  donateText: { color: BRAND.navy, fontSize: 16, fontWeight: "800" },
  webHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  webTitle: { color: "#fff", fontSize: 16, fontWeight: "700" },
  webClose: { backgroundColor: BRAND.gold, paddingHorizontal: 18, paddingVertical: 8, borderRadius: 8 },
  webCloseText: { color: BRAND.navy, fontWeight: "800" },
  adminBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "center",
    padding: 24,
  },
  adminCard: { backgroundColor: "#fff", borderRadius: 16, padding: 22 },
  adminTitle: { fontSize: 20, fontWeight: "800", color: BRAND.navy, marginBottom: 14 },
  adminBtn: { flex: 0, marginTop: 14 },
  adminCancel: { alignSelf: "center", marginTop: 16, padding: 8 },
  welcome: {
    flex: 1,
    backgroundColor: BRAND.navy,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  welcomeLogo: { width: 170, height: 125, backgroundColor: "#fff", borderRadius: 16, marginBottom: 18 },
  welcomeName: { color: "#fff", fontSize: 46, fontWeight: "800", textAlign: "center" },
  welcomeHoliday: { alignItems: "center", marginTop: 14 },
  welcomeHolidayText: { color: BRAND.goldLight, fontSize: 30, fontWeight: "800", textAlign: "center" },
  welcomeHebrew: { color: BRAND.goldLight, fontSize: 24, marginTop: 4, textAlign: "center" },
  welcomeNote: { color: "#cdd7e8", fontSize: 16, marginTop: 4 },
  welcomeDay: { color: "#fff", fontSize: 28, fontWeight: "700", marginTop: 16, textAlign: "center" },
  welcomeDate: { color: "#cdd7e8", fontSize: 16, marginTop: 8 },
  footer: { textAlign: "center", color: "#9aa4b2", fontSize: 12, padding: 20 },
});
