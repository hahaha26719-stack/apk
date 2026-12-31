import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Alert,
  Modal,
  NativeModules,
  Platform,
  SafeAreaView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";
import { WebView } from "react-native-webview";

import { api } from "./src/api";
import { BRAND } from "./src/config";

const LOGO = require("./assets/logo.png");
const MAX_ID_LENGTH = 10;
const KEYS = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
  ["Clear", "0", "⌫"],
];

export default function App() {
  const [studentId, setStudentId] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null); // last CheckResponse
  const [error, setError] = useState("");
  const [donationUrl, setDonationUrl] = useState("");
  const [showDonate, setShowDonate] = useState(false);

  // Gentle pulse so the Donate button catches the eye.
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.07, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  const [welcome, setWelcome] = useState(null); // { name, today, action } after sign in/out

  // A half-typed ID is cleared after 20 seconds, so the next student starts fresh.
  useEffect(() => {
    if (!studentId) return;
    const t = setTimeout(() => setStudentId(""), 20000);
    return () => clearTimeout(t);
  }, [studentId]);

  // The welcome screen closes by itself after 5 seconds, or on tap.
  useEffect(() => {
    if (!welcome) return;
    const t = setTimeout(() => setWelcome(null), 4000);
    return () => clearTimeout(t);
  }, [welcome]);

  // Hidden admin menu: tap the logo 7 times within 4 seconds.
  const taps = useRef([]);
  const [adminStep, setAdminStep] = useState(null); // null | "login" | "menu"
  const [adminUser, setAdminUser] = useState("");
  const [adminPass, setAdminPass] = useState("");
  const [adminError, setAdminError] = useState("");
  const [adminBusy, setAdminBusy] = useState(false);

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

  function pressKey(k) {
    setError("");
    if (k === "Clear") setStudentId("");
    else if (k === "⌫") setStudentId((v) => v.slice(0, -1));
    else setStudentId((v) => (v.length < MAX_ID_LENGTH ? v + k : v));
  }

  async function doAction(kind) {
    const sid = studentId.trim();
    if (!sid) {
      setError("Type your Student ID first.");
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
      const first = res.first_name || (res.student_name || "").split(" ")[0];
      setWelcome({ name: first, today: res.today || localToday(), action: res.action });
      setStudentId("");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }


  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <View style={styles.scroll}>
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
              <Animated.View style={[styles.donateWrap, { transform: [{ scale: pulse }] }]}>
                <TouchableOpacity style={styles.donateBtn} activeOpacity={0.85} onPress={() => setShowDonate(true)}>
                  <Text style={styles.donateText}>❤  DONATE</Text>
                  <Text style={styles.donateSub}>Support {BRAND.nameEn}</Text>
                </TouchableOpacity>
              </Animated.View>
            ) : null}
          </View>

          {/* Keypad sign in (right) */}
          <View style={styles.right}>
            <View style={styles.card}>
              <Text style={styles.label}>Type your Student ID</Text>
              <View style={styles.idBox}>
                <Text style={[styles.idText, !studentId && styles.idPlaceholder]}>
                  {studentId || "Student ID"}
                </Text>
              </View>
              <View style={styles.padRow}>
                <View style={styles.pad}>
                  {KEYS.map((row) => (
                    <View key={row.join("")} style={styles.padLine}>
                      {row.map((k) => (
                        <TouchableOpacity
                          key={k}
                          style={[styles.key, (k === "Clear" || k === "⌫") && styles.keyAlt]}
                          onPress={() => pressKey(k)}
                        >
                          <Text style={[styles.keyText, k === "Clear" && styles.keyTextSmall]}>{k}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ))}
                </View>
                <View style={styles.side}>
                  <TouchableOpacity
                    style={[styles.bigBtn, { backgroundColor: BRAND.green }, !studentId && styles.bigBtnOff]}
                    onPress={() => doAction("in")}
                    disabled={loading || !studentId}
                  >
                    <Text style={styles.bigBtnText}>Sign In</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.bigBtn, { backgroundColor: BRAND.red }, !studentId && styles.bigBtnOff]}
                    onPress={() => doAction("out")}
                    disabled={loading || !studentId}
                  >
                    <Text style={styles.bigBtnText}>Sign Out</Text>
                  </TouchableOpacity>
                </View>
              </View>
              {loading && <ActivityIndicator color={BRAND.blue} style={{ marginTop: 12 }} />}
              {error ? (
                <View style={styles.resultErr}>
                  <Text style={styles.errText}>{error}</Text>
                </View>
              ) : null}
            </View>
          </View>
          </View>
        </View>

        <Modal visible={!!welcome} animationType="fade" onRequestClose={() => setWelcome(null)}>
          <TouchableOpacity activeOpacity={1} style={styles.welcome} onPress={() => setWelcome(null)}>
            <Image source={LOGO} style={styles.welcomeLogo} resizeMode="contain" />
            <Text style={styles.welcomeName}>
              {welcome?.action === "out" ? "Goodbye" : "Welcome"}, {welcome?.name}!
            </Text>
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
  scroll: { flex: 1, backgroundColor: BRAND.bg },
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
  donateWrap: { alignSelf: "stretch", marginTop: 24, marginHorizontal: 8 },
  donateBtn: {
    paddingVertical: 18,
    borderRadius: 16,
    alignItems: "center",
    backgroundColor: "#f5c542",
    borderWidth: 3,
    borderColor: "#fff3c4",
    shadowColor: "#f5c542",
    shadowOpacity: 0.9,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 12,
  },
  donateText: { color: BRAND.navy, fontSize: 26, fontWeight: "900", letterSpacing: 2 },
  donateSub: { color: BRAND.navy, fontSize: 14, fontWeight: "700", marginTop: 2 },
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
  idBox: {
    borderWidth: 2,
    borderColor: "#e3e8f0",
    borderRadius: 12,
    paddingVertical: 10,
    alignItems: "center",
    backgroundColor: "#f8fafc",
  },
  idText: { fontSize: 34, fontWeight: "800", color: BRAND.navy, letterSpacing: 4 },
  idPlaceholder: { color: "#b6bfcc", fontWeight: "600", letterSpacing: 0, fontSize: 24 },
  padRow: { flexDirection: "row", gap: 14, marginTop: 14 },
  pad: { flex: 1.5, gap: 10 },
  padLine: { flexDirection: "row", gap: 10 },
  key: {
    flex: 1,
    height: 62,
    borderRadius: 12,
    backgroundColor: "#eef2f8",
    alignItems: "center",
    justifyContent: "center",
  },
  keyAlt: { backgroundColor: "#dde3ee" },
  keyText: { fontSize: 28, fontWeight: "700", color: BRAND.navy },
  keyTextSmall: { fontSize: 18 },
  side: { flex: 1, gap: 14 },
  bigBtn: { flex: 1, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  bigBtnOff: { opacity: 0.45 },
  bigBtnText: { color: "#fff", fontSize: 26, fontWeight: "800" },
  footer: { textAlign: "center", color: "#9aa4b2", fontSize: 12, padding: 20 },
});
