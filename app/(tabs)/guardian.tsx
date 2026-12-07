

import React, { useEffect, useRef, useCallback, useMemo } from "react";
import {
  View,
  Text,
  Platform,
  Alert,
  Linking,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import MapView, { Region } from "react-native-maps";
import BottomSheet, { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useLocalSearchParams } from "expo-router";
import { guardianStyles as styles } from "@/styles/guardian";
import {
  useGuardianState,
  AlertModal,
  AlarmBanner,
  UserSelector,
  GuardianMap,
  HomeLocationPanel,
  SafeZonePanel,
} from "@/components/guardian";

const SNAP_POINTS = [80, "28%", "45%", "92%"];
const SNAP = { COLLAPSED: 0, PEEK: 1, HALF: 2, FULL: 3 };
const TOP_OVERLAY_CONTENT_HEIGHT = 138;

export default function GuardianScreen() {
  const mapRef = useRef<MapView>(null);
  const bottomSheetRef = useRef<BottomSheet>(null);
  const snapPoints = useMemo(() => SNAP_POINTS, []);
  const insets = useSafeAreaInsets();

  const {
    linkedUsers,
    selectedUser,
    dropdownVisible,
    setDropdownVisible,
    selectUser,
    loadingUser,
    userLocation,
    homeLocation,
    lastUpdated,
    isOutside,
    isAwayFromHome,
    mapMode,
    setMapMode,
    safeZones,
    selectedCenter,
    setSelectedCenter,
    radius,
    setRadius,
    pendingHome,
    setPendingHome,
    isFollowing,
    setIsFollowing,
    hasInitialFit,
    activateSafeZone,
    saveHomeLocation,
    savingHome,
    editingZone,
    editRadius,
    setEditRadius,
    editCenter,
    setEditCenter,
    savingZone,
    startEditZone,
    saveEditedZone,
    deleteZone,
    cancelEditZone,
    zoneName,
    setZoneName,
    editZoneName,
    setEditZoneName,
    alarm,
    alertModal,
    hideAlert,
  } = useGuardianState();

  const followActive = isFollowing && mapMode === "none";

  // ─── Initial map fit ────────────────────────────────────────────────────────
  useEffect(() => {
    if (userLocation && mapRef.current && !hasInitialFit.current) {
      hasInitialFit.current = true;
      const coords = [userLocation];
      if (homeLocation) coords.push(homeLocation);
      mapRef.current.fitToCoordinates(coords, {
        edgePadding: { top: 80, right: 80, bottom: 80, left: 80 },
        animated: true,
      });
    }
  }, [userLocation, homeLocation]);

  // ─── Auto-follow ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!userLocation || !mapRef.current || !followActive) return;
    mapRef.current.animateToRegion(
      {
        latitude: userLocation.latitude,
        longitude: userLocation.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      },
      800
    );
  }, [userLocation, followActive]);

  // ─── Go to user ─────────────────────────────────────────────────────────────
  const locateUser = useCallback(() => {
    if (!userLocation || !mapRef.current) return;
    bottomSheetRef.current?.snapToIndex(SNAP.PEEK);
    mapRef.current.animateToRegion(
      {
        latitude: userLocation.latitude,
        longitude: userLocation.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      },
      500
    );
  }, [userLocation]);

  // ─── Set home at user location ──────────────────────────────────────────────
  const { userId: pushUserId, at: pushAt } = useLocalSearchParams<{
    userId?: string;
    at?: string;
  }>();
  const handledPushRef = useRef("");

  useEffect(() => {
    if (!pushUserId || !pushAt || handledPushRef.current === pushAt) return;
    const target = linkedUsers.find((u) => u.user_id === pushUserId);
    if (!target) return;
    handledPushRef.current = pushAt;
    selectUser(target);
  }, [pushUserId, pushAt, linkedUsers]);

  const callUser = () => {
    const phone = selectedUser?.phone;
    if (!phone) return;
    hideAlert();
    Linking.openURL(`tel:${phone}`).catch(() =>
      Alert.alert("Could not open the dialer.")
    );
  };

  const showUserOnMap = () => {
    hideAlert();
    setIsFollowing(true);
    locateUser();
  };

  const setHomeAtUserLocation = useCallback(() => {
    if (!userLocation) {
      Alert.alert("User location not available yet.");
      return;
    }
    Alert.alert(
      "Set Home",
      `Set ${selectedUser?.name}'s current location as home?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Confirm",
          onPress: async () => await saveHomeLocation(userLocation),
        },
      ]
    );
  }, [userLocation, selectedUser, saveHomeLocation]);

  // ─── Map press ──────────────────────────────────────────────────────────────
  type Point = { latitude: number; longitude: number };

  const lastRegionRef = useRef<Region | null>(null);
  const wasPositioningRef = useRef(false);
  const activeRadius =
    mapMode === "safeZone" ? radius : mapMode === "editSafeZone" ? editRadius : 100;

  const zoomTo = (point: Point, r: number) => {
    const delta = Math.max(0.004, (r * 2 * 2.5) / 111320);
    mapRef.current?.animateToRegion(
      {
        latitude: point.latitude,
        longitude: point.longitude,
        latitudeDelta: delta,
        longitudeDelta: delta,
      },
      400
    );
  };

  const setPoint = (point: Point) => {
    if (mapMode === "safeZone") setSelectedCenter(point);
    else if (mapMode === "setHome") setPendingHome(point);
    else if (mapMode === "editSafeZone") setEditCenter(point);
  };

  const handleMapPress = (e: any) => {
    if (mapMode === "none") return;
    const { latitude, longitude } = e.nativeEvent.coordinate;
    setPoint({ latitude, longitude });
    mapRef.current?.animateCamera({ center: { latitude, longitude } }, { duration: 300 });
  };

  const handleRegionChange = (region: Region, details?: { isGesture?: boolean }) => {
    lastRegionRef.current = region;
    if (mapMode === "none" || details?.isGesture === false) return;
    setPoint({ latitude: region.latitude, longitude: region.longitude });
  };

  // ─── Safe zone / set home modes ─────────────────────────────────────────────
  const currentCenter = (): Point => {
    const region = lastRegionRef.current;
    if (region) return { latitude: region.latitude, longitude: region.longitude };
    return userLocation ?? homeLocation ?? { latitude: 28.6139, longitude: 77.209 };
  };

  const startSafeZoneMode = () => {
    setSelectedCenter(currentCenter());
    setMapMode("safeZone");
  };

  const startSetHomeMode = () => {
    setPendingHome(homeLocation ?? currentCenter());
    setMapMode("setHome");
  };

  useEffect(() => {
    if (mapMode === "none") {
      if (wasPositioningRef.current) bottomSheetRef.current?.snapToIndex(SNAP.PEEK);
      wasPositioningRef.current = false;
      return;
    }
    wasPositioningRef.current = true;
    bottomSheetRef.current?.snapToIndex(SNAP.HALF);
    const target =
      mapMode === "safeZone"
        ? selectedCenter
        : mapMode === "editSafeZone"
          ? editCenter
          : pendingHome;
    if (!target) return;
    const timer = setTimeout(() => zoomTo(target, activeRadius), 350);
    return () => clearTimeout(timer);
  }, [mapMode, editingZone?.id, activeRadius]);

  const initialRegion = {
    latitude: userLocation?.latitude ?? homeLocation?.latitude ?? 28.6139,
    longitude: userLocation?.longitude ?? homeLocation?.longitude ?? 77.209,
    latitudeDelta: 0.05,
    longitudeDelta: 0.05,
  };

  const fabTopOffset = insets.top + TOP_OVERLAY_CONTENT_HEIGHT;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaView style={{ flex: 1 }} edges={[]}>

        {/* ── Full-screen map ── */}
        {!loadingUser && selectedUser && Platform.OS !== "web" && (
          <View style={StyleSheet.absoluteFill}>
            <GuardianMap
              mapRef={mapRef}
              initialRegion={initialRegion}
              userLocation={userLocation}
              homeLocation={homeLocation}
              pendingHome={pendingHome}
              safeZones={safeZones}
              selectedCenter={selectedCenter}
              radius={radius}
              mapMode={mapMode}
              isOutside={isOutside}
              isFollowing={followActive}
              savingHome={savingHome}
              selectedUserName={selectedUser.name}
              editingZone={editingZone}
              editCenter={editCenter}
              editRadius={editRadius}
              onMapPress={handleMapPress}
              onRegionChangeComplete={handleRegionChange}
              onPanDrag={() => setIsFollowing(false)}
              onToggleFollow={() => setIsFollowing((prev) => !prev)}
              onLocateUser={locateUser}
              onSetHomeAtUserLocation={setHomeAtUserLocation}
              onEditZone={startEditZone}
              fabTopOffset={fabTopOffset}
            />
          </View>
        )}

        {/* ── Top overlay ── */}
        <View
          style={[localStyles.topOverlay, { paddingTop: insets.top + 8 }]}
          pointerEvents="box-none"
        >
          <Text style={[styles.title, localStyles.titleText]}>
            Guardian View
          </Text>
          <AlertModal
            alertModal={alertModal}
            onDismiss={hideAlert}
            onCall={
              alarm.activeAlarm === "panic" && selectedUser?.phone
                ? callUser
                : undefined
            }
            onShowOnMap={
              alarm.activeAlarm === "panic" && userLocation
                ? showUserOnMap
                : undefined
            }
          />
          <AlarmBanner
            activeAlarm={alarm.activeAlarm}
            alarmBgColor={alarm.alarmBgColor}
            alarmIcon={alarm.alarmIcon}
            alarmTitle={alarm.alarmTitle}
            userName={selectedUser?.name ?? ""}
            onDismiss={alarm.dismissAlarm}
          />
          <UserSelector
            linkedUsers={linkedUsers}
            selectedUser={selectedUser}
            dropdownVisible={dropdownVisible}
            onOpenDropdown={() => setDropdownVisible(true)}
            onCloseDropdown={() => setDropdownVisible(false)}
            onSelectUser={selectUser}
          />
          {loadingUser && (
            <View style={{ alignItems: "center", padding: 20 }}>
              <ActivityIndicator size="large" color="#16a34a" />
            </View>
          )}
        </View>

        {/* ── Bottom Sheet ── */}
        {!loadingUser && selectedUser && Platform.OS !== "web" && (
          <BottomSheet
            ref={bottomSheetRef}
            index={SNAP.PEEK}
            snapPoints={snapPoints}
            handleComponent={CustomHandle}
            backgroundStyle={localStyles.sheetBackground}
            enableContentPanningGesture={true}
            enableHandlePanningGesture={true}
            style={{ zIndex: 20 }}
          >
            <BottomSheetScrollView
              contentContainerStyle={[
                localStyles.sheetContent,
                { paddingBottom: insets.bottom + 80 },
              ]}
            >
              {(mapMode === "none" || mapMode === "setHome") && (
              <HomeLocationPanel
                userName={selectedUser.name}
                hasHome={!!homeLocation}
                mapMode={mapMode}
                pendingHome={pendingHome}
                savingHome={savingHome}
                onStartSetHome={startSetHomeMode}
                onConfirmHome={() =>
                  pendingHome && saveHomeLocation(pendingHome)
                }
                onCancel={() => {
                  setMapMode("none");
                  setPendingHome(null);
                }}
              />
              )}
              {mapMode !== "setHome" && (
              <SafeZonePanel
                mapMode={mapMode}
                radius={radius}
                selectedCenter={selectedCenter}
                onSetRadius={setRadius}
                onStartSafeZone={startSafeZoneMode}
                onConfirmSafeZone={activateSafeZone}
                onCancel={() => {
                  setMapMode("none");
                  setSelectedCenter(null);
                }}
                safeZones={safeZones}
                onEditZone={startEditZone}
                onDeleteZone={deleteZone}
                editingZone={editingZone}
                editRadius={editRadius}
                editCenter={editCenter}
                savingZone={savingZone}
                onSetEditRadius={setEditRadius}
                onSaveEdit={saveEditedZone}
                onCancelEdit={cancelEditZone}
                zoneName={zoneName}
                onSetZoneName={setZoneName}
                editZoneName={editZoneName}
                onSetEditZoneName={setEditZoneName}
                onNameFocus={() => bottomSheetRef.current?.snapToIndex(SNAP.FULL)}
              />
              )}
            </BottomSheetScrollView>
          </BottomSheet>
        )}

      </SafeAreaView>
    </GestureHandlerRootView>
  );
}

function CustomHandle() {
  return (
    <View style={localStyles.handleContainer}>
      <View style={localStyles.handleBar} />
    </View>
  );
}

const localStyles = StyleSheet.create({
  topOverlay: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
    backgroundColor: "rgba(255,255,255,0.93)",
    paddingBottom: 10,
    paddingHorizontal: 12,
  },
  titleText: {
    marginBottom: 4,
  },
  sheetBackground: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: -3 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 12,
  },
  sheetContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  handleContainer: {
    height: 24,
    alignItems: "center",
    justifyContent: "center",
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    backgroundColor: "#ffffff",
  },
  handleBar: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: "#d1d5db",
  },
});