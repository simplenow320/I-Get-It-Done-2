import React, { useState } from "react";
import { StyleSheet, View, Pressable, TextInput, Modal, ActivityIndicator, Linking, Platform, Share } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHeaderHeight } from "@react-navigation/elements";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Feather } from "@expo/vector-icons";
import Animated, { FadeInUp } from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { LinearGradient } from "expo-linear-gradient";

import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { ThemedText } from "@/components/ThemedText";
import StreakBadge from "@/components/StreakBadge";
import { NotificationSettings } from "@/components/NotificationSettings";
import { DailyReminderSettings } from "@/components/DailyReminderSettings";
import { useTheme } from "@/hooks/useTheme";
import { useSubscriptionWithFocusRefetch } from "@/hooks/useSubscription";
import { Spacing, BorderRadius, LaneColors } from "@/constants/theme";
import { useTaskStore } from "@/stores/TaskStore";
import { useGamification, Level } from "@/stores/GamificationStore";
import { ProfileStackParamList } from "@/navigation/ProfileStackNavigator";
import { useAuth } from "@/contexts/AuthContext";
import { apiRequest, getApiUrl, getAuthHeaders } from "@/lib/query-client";
import { showMessage } from "@/lib/alerts";

type NavigationProp = NativeStackNavigationProp<ProfileStackParamList, "Profile">;
type ThemeMode = "light" | "dark" | "system";

const LEVEL_LABELS: Record<Level, string> = {
  starter: "Starter",
  focused: "Focused",
  productive: "Productive",
  unstoppable: "Unstoppable",
  legendary: "Legendary",
};

const LEVEL_COLORS: Record<Level, string> = {
  starter: LaneColors.later.primary,
  focused: LaneColors.soon.primary,
  productive: LaneColors.now.primary,
  unstoppable: LaneColors.park.primary,
  legendary: "#FFD700",
};

export default function ProfileScreen() {
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const tabBarHeight = useBottomTabBarHeight();
  const { theme, isDark, mode, setMode } = useTheme();
  const navigation = useNavigation<NavigationProp>();
  const { settings, userId } = useTaskStore();
  const { logout, user } = useAuth();
  const { isPro, hasProFeatures, isTrialing, isPastDue, trialDaysRemaining, freeTrialActive, freeTasksRemaining } = useSubscriptionWithFocusRefetch();
  
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const {
    currentStreak,
    longestStreak,
    totalTasksCompleted,
    totalFocusMinutes,
    points,
    level,
    getLevelProgress,
    getPointsToNextLevel,
    getWeeklyStats,
    achievements,
  } = useGamification();

  const weeklyStats = getWeeklyStats();
  const levelProgress = getLevelProgress();
  const pointsToNext = getPointsToNextLevel();
  const unlockedAchievements = achievements.filter((a) => a.unlockedAt).length;

  const handleWeeklyReset = () => {
    navigation.navigate("WeeklyReset");
  };

  const handleNotificationSettings = () => {
    Haptics.selectionAsync();
    navigation.navigate("NotificationSettings");
  };

  const handleConnectorSettings = () => {
    Haptics.selectionAsync();
    navigation.navigate("ConnectorSettings");
  };

  const handleLaneTimings = () => {
    Haptics.selectionAsync();
    navigation.navigate("LaneTimingsSettings");
  };

  const handleModeSettings = () => {
    Haptics.selectionAsync();
    navigation.navigate("ModeSettings");
  };

  const handleHowItWorks = () => {
    Haptics.selectionAsync();
    navigation.navigate("HowItWorks");
  };

  const handleSubscription = () => {
    Haptics.selectionAsync();
    navigation.navigate("Subscription");
  };

  const handleShowTour = () => {
    Haptics.selectionAsync();
    navigation.navigate("TourLanding", { isTour: true });
  };

  const handleChangePassword = () => {
    Haptics.selectionAsync();
    navigation.navigate("ChangePassword");
  };

  const handleSupport = () => {
    Haptics.selectionAsync();
    navigation.navigate("Support");
  };

  const handlePrivacyPolicy = async () => {
    Haptics.selectionAsync();
    try {
      await Linking.openURL("https://igetitdone.co/privacy");
    } catch (error) {
      showMessage("Error", "Could not open Privacy Policy");
    }
  };

  const handleThemeChange = (newMode: ThemeMode) => {
    Haptics.selectionAsync();
    setMode(newMode);
  };

  const handleLogout = async () => {
    Haptics.selectionAsync();
    await logout();
  };

  // Download a copy of everything saved under this account (own data only).
  const [isExporting, setIsExporting] = useState(false);
  const handleExportData = async () => {
    setIsExporting(true);
    try {
      const url = new URL("/api/auth/me/export", getApiUrl());
      const response = await fetch(url, { headers: { ...(await getAuthHeaders()) }, credentials: "include" });
      if (!response.ok) {
        showMessage("Download failed", response.status === 429 ? "Please wait a minute and try again." : "Please try again.");
        return;
      }
      const text = await response.text();
      if (Platform.OS === "web") {
        const blobUrl = URL.createObjectURL(new Blob([text], { type: "application/json" }));
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = `i-get-it-done-my-data-${new Date().toISOString().slice(0, 10)}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
      } else {
        await Share.share({ title: "My I Get It Done data", message: text });
      }
    } catch {
      showMessage("Download failed", "Please try again.");
    } finally {
      setIsExporting(false);
    }
  };

  const handleDeleteAccount = () => {
    Haptics.selectionAsync();
    setShowDeleteModal(true);
    setDeletePassword("");
    setDeleteError("");
  };

  const confirmDeleteAccount = async () => {
    if (!deletePassword.trim()) {
      setDeleteError("Please enter your password");
      return;
    }
    
    if (!userId) {
      setDeleteError("Not logged in");
      return;
    }
    
    setIsDeleting(true);
    setDeleteError("");
    
    try {
      const baseUrl = getApiUrl();
      const url = new URL(`/api/account/${userId}`, baseUrl);
      const authHeaders = await getAuthHeaders();
      
      const response = await fetch(url, {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders,
        },
        body: JSON.stringify({ password: deletePassword }),
        credentials: "include",
      });
      
      const data = await response.json();
      
      if (!response.ok) {
        setDeleteError(data.error || "Failed to delete account");
        setIsDeleting(false);
        return;
      }
      
      setShowDeleteModal(false);
      await logout();
    } catch (error) {
      setDeleteError("Failed to delete account");
      setIsDeleting(false);
    }
  };

  const themeOptions: { mode: ThemeMode; label: string; icon: string }[] = [
    { mode: "light", label: "Light", icon: "sun" },
    { mode: "dark", label: "Dark", icon: "moon" },
    { mode: "system", label: "Auto", icon: "smartphone" },
  ];

  return (
    <KeyboardAwareScrollViewCompat
      style={[styles.container, { backgroundColor: theme.backgroundRoot }]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: headerHeight + Spacing.lg,
          paddingBottom: tabBarHeight + Spacing.xl,
        },
      ]}
      scrollIndicatorInsets={{ bottom: insets.bottom }}
    >
      <Animated.View entering={FadeInUp.delay(100).duration(400)}>
        <StreakBadge streak={currentStreak} />
      </Animated.View>

      <Animated.View entering={FadeInUp.delay(150).duration(400)} style={styles.levelCard}>
        <View style={styles.levelHeader}>
          <View style={[styles.levelBadge, { backgroundColor: LEVEL_COLORS[level] }]}>
            <Feather name="award" size={20} color="#FFFFFF" />
          </View>
          <View style={styles.levelInfo}>
            <ThemedText type="h4">{LEVEL_LABELS[level]}</ThemedText>
            <ThemedText type="small" secondary>
              {points} points
            </ThemedText>
          </View>
        </View>
        <View style={styles.progressContainer}>
          <View style={[styles.progressTrack, { backgroundColor: isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.05)" }]}>
            <View
              style={[
                styles.progressFill,
                { width: `${levelProgress}%`, backgroundColor: LEVEL_COLORS[level] },
              ]}
            />
          </View>
          {pointsToNext > 0 ? (
            <ThemedText type="small" secondary style={styles.progressText}>
              {pointsToNext} points to next level
            </ThemedText>
          ) : (
            <ThemedText type="small" secondary style={styles.progressText}>
              Max level reached
            </ThemedText>
          )}
        </View>
      </Animated.View>

      <Animated.View entering={FadeInUp.delay(200).duration(400)}>
        <ThemedText type="h4" style={styles.sectionTitle}>
          Stats
        </ThemedText>
        <View style={[styles.statsGrid, { backgroundColor: theme.backgroundDefault }]}>
          <View style={styles.statBox}>
            <ThemedText type="hero" style={[styles.statNumber, { color: LaneColors.now.primary }]}>
              {weeklyStats.tasksCompleted}
            </ThemedText>
            <ThemedText type="small" secondary>
              Tasks This Week
            </ThemedText>
          </View>
          <View style={[styles.statDividerV, { backgroundColor: theme.border }]} />
          <View style={styles.statBox}>
            <ThemedText type="hero" style={[styles.statNumber, { color: LaneColors.soon.primary }]}>
              {weeklyStats.focusMinutes}
            </ThemedText>
            <ThemedText type="small" secondary>
              Focus Minutes
            </ThemedText>
          </View>
        </View>
        <View style={[styles.statsGrid, { backgroundColor: theme.backgroundDefault, marginTop: Spacing.sm }]}>
          <View style={styles.statBox}>
            <ThemedText type="hero" style={[styles.statNumber, { color: LaneColors.later.primary }]}>
              {totalTasksCompleted}
            </ThemedText>
            <ThemedText type="small" secondary>
              Total Tasks
            </ThemedText>
          </View>
          <View style={[styles.statDividerV, { backgroundColor: theme.border }]} />
          <View style={styles.statBox}>
            <ThemedText type="hero" style={[styles.statNumber, { color: LaneColors.park.primary }]}>
              {longestStreak}
            </ThemedText>
            <ThemedText type="small" secondary>
              Best Streak
            </ThemedText>
          </View>
        </View>
      </Animated.View>

      <Animated.View entering={FadeInUp.delay(250).duration(400)}>
        <ThemedText type="h4" style={styles.sectionTitle}>
          Achievements
        </ThemedText>
        <View style={[styles.achievementsCard, { backgroundColor: theme.backgroundDefault }]}>
          <View style={styles.achievementsHeader}>
            <Feather name="star" size={24} color="#FFD700" />
            <ThemedText type="h3" style={styles.achievementsCount}>
              {unlockedAchievements} / {achievements.length}
            </ThemedText>
          </View>
          <View style={styles.achievementsList}>
            {achievements.slice(0, 4).map((achievement) => (
              <View
                key={achievement.id}
                style={[
                  styles.achievementItem,
                  !achievement.unlockedAt && styles.achievementLocked,
                ]}
              >
                <Feather
                  name={achievement.icon as any}
                  size={16}
                  color={achievement.unlockedAt ? LaneColors.now.primary : theme.textSecondary}
                />
              </View>
            ))}
          </View>
          <ThemedText type="small" secondary style={styles.achievementsHint}>
            Complete tasks to unlock more
          </ThemedText>
        </View>
      </Animated.View>

      <Animated.View entering={FadeInUp.delay(300).duration(400)}>
        <ThemedText type="h4" style={styles.sectionTitle}>
          Appearance
        </ThemedText>
        <View style={[styles.themeSelector, { backgroundColor: theme.backgroundDefault }]}>
          {themeOptions.map((option) => (
            <Pressable
              key={option.mode}
              onPress={() => handleThemeChange(option.mode)}
              style={[
                styles.themeOption,
                mode === option.mode && {
                  backgroundColor: isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.05)",
                },
              ]}
            >
              <Feather
                name={option.icon as any}
                size={20}
                color={mode === option.mode ? LaneColors.now.primary : theme.textSecondary}
              />
              <ThemedText
                type="small"
                style={[
                  styles.themeLabel,
                  mode === option.mode && { color: LaneColors.now.primary, fontWeight: "600" },
                ]}
              >
                {option.label}
              </ThemedText>
            </Pressable>
          ))}
        </View>
      </Animated.View>

      {!hasProFeatures ? (
        <Animated.View entering={FadeInUp.delay(350).duration(400)}>
          <Pressable onPress={handleSubscription} style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]}>
            <LinearGradient
              colors={LaneColors.now.gradient as [string, string]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.proCard}
            >
              <View style={styles.proCardContent}>
                <View style={styles.proIconContainer}>
                  <Feather name="star" size={24} color="#FFFFFF" />
                </View>
                <View style={styles.proTextContainer}>
                  <ThemedText type="h4" style={styles.proTitle}>
                    Upgrade to Pro
                  </ThemedText>
                  <ThemedText type="small" style={styles.proSubtitle}>
                    Unlock voice, focus mode & more
                  </ThemedText>
                </View>
                <Feather name="chevron-right" size={24} color="#FFFFFF" />
              </View>
            </LinearGradient>
          </Pressable>
        </Animated.View>
      ) : freeTrialActive && !isPro ? (
        <Animated.View entering={FadeInUp.delay(350).duration(400)}>
          <Pressable onPress={handleSubscription} style={({ pressed }) => [{ opacity: pressed ? 0.9 : 1 }]}>
            <View style={[styles.proActiveCard, { backgroundColor: theme.backgroundDefault }]}>
              <View style={[styles.proBadge, { backgroundColor: LaneColors.soon.primary + "15" }]}>
                <Feather name="zap" size={20} color={LaneColors.soon.primary} />
              </View>
              <View style={styles.proActiveContent}>
                <ThemedText type="h4">Free Trial</ThemedText>
                <ThemedText type="small" secondary>
                  {freeTasksRemaining} free task{freeTasksRemaining !== 1 ? "s" : ""} remaining
                </ThemedText>
              </View>
              <ThemedText type="small" style={{ color: LaneColors.now.primary }}>
                Upgrade
              </ThemedText>
            </View>
          </Pressable>
        </Animated.View>
      ) : (
        <Animated.View entering={FadeInUp.delay(350).duration(400)}>
          <View style={[styles.proActiveCard, { backgroundColor: theme.backgroundDefault }]}>
            <View style={[styles.proBadge, { backgroundColor: isPastDue ? LaneColors.now.primary + "15" : LaneColors.later.primary + "15" }]}>
              <Feather name={isPastDue ? "alert-circle" : "check-circle"} size={20} color={isPastDue ? LaneColors.now.primary : LaneColors.later.primary} />
            </View>
            <View style={styles.proActiveContent}>
              <ThemedText type="h4">{isPastDue ? "Payment Issue" : "Pro Member"}</ThemedText>
              <ThemedText type="small" secondary>
                {isPastDue
                  ? "Please update payment method"
                  : isTrialing
                  ? `${trialDaysRemaining} day${trialDaysRemaining !== 1 ? "s" : ""} left in trial`
                  : "Full access enabled"}
              </ThemedText>
            </View>
            <Pressable onPress={handleSubscription}>
              <ThemedText type="small" style={{ color: isPastDue ? LaneColors.now.primary : LaneColors.later.primary }}>
                {isPastDue ? "Fix" : "Manage"}
              </ThemedText>
            </Pressable>
          </View>
        </Animated.View>
      )}

      <Animated.View entering={FadeInUp.delay(400).duration(400)}>
        <ThemedText type="h4" style={styles.sectionTitle}>
          Quick Actions
        </ThemedText>
        <View style={[styles.menuGroup, { backgroundColor: theme.backgroundDefault }]}>
          <Pressable
            onPress={handleWeeklyReset}
            style={({ pressed }) => [
              styles.menuItemInGroup,
              { opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <View style={[styles.menuIcon, { backgroundColor: LaneColors.soon.primary }]}>
              <Feather name="refresh-cw" size={20} color="#FFFFFF" />
            </View>
            <View style={styles.menuContent}>
              <ThemedText type="body" style={{ fontWeight: "500" }}>
                Weekly Reset
              </ThemedText>
              <ThemedText type="small" secondary>
                Review your progress
              </ThemedText>
            </View>
            <Feather name="chevron-right" size={20} color={theme.textSecondary} />
          </Pressable>
          <View style={[styles.menuDivider, { backgroundColor: theme.border }]} />
          <Pressable
            onPress={handleHowItWorks}
            style={({ pressed }) => [
              styles.menuItemInGroup,
              { opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <View style={[styles.menuIcon, { backgroundColor: LaneColors.now.primary }]}>
              <Feather name="help-circle" size={20} color="#FFFFFF" />
            </View>
            <View style={styles.menuContent}>
              <ThemedText type="body" style={{ fontWeight: "500" }}>
                How It Works
              </ThemedText>
              <ThemedText type="small" secondary>
                Features and FAQ
              </ThemedText>
            </View>
            <Feather name="chevron-right" size={20} color={theme.textSecondary} />
          </Pressable>
          <View style={[styles.menuDivider, { backgroundColor: theme.border }]} />
          <Pressable
            onPress={handleShowTour}
            style={({ pressed }) => [
              styles.menuItemInGroup,
              { opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <View style={[styles.menuIcon, { backgroundColor: LaneColors.later.primary }]}>
              <Feather name="play" size={20} color="#FFFFFF" />
            </View>
            <View style={styles.menuContent}>
              <ThemedText type="body" style={{ fontWeight: "500" }}>
                See the Tour
              </ThemedText>
              <ThemedText type="small" secondary>
                Watch the intro again
              </ThemedText>
            </View>
            <Feather name="chevron-right" size={20} color={theme.textSecondary} />
          </Pressable>
        </View>
      </Animated.View>

      <Animated.View entering={FadeInUp.delay(400).duration(400)}>
        <ThemedText type="h4" style={styles.sectionTitle}>
          Notifications
        </ThemedText>
        {userId ? <NotificationSettings userId={userId} /> : null}
        {userId ? <DailyReminderSettings userId={userId} /> : null}
      </Animated.View>

      <Animated.View entering={FadeInUp.delay(450).duration(400)}>
        <ThemedText type="h4" style={styles.sectionTitle}>
          Settings
        </ThemedText>
        <View style={[styles.menuGroup, { backgroundColor: theme.backgroundDefault }]}>
          <Pressable
            onPress={handleNotificationSettings}
            style={({ pressed }) => [
              styles.menuItemInGroup,
              { opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <View style={[styles.menuIcon, { backgroundColor: LaneColors.now.primary }]}>
              <Feather name="bell" size={20} color="#FFFFFF" />
            </View>
            <View style={styles.menuContent}>
              <ThemedText type="body" style={{ fontWeight: "500" }}>
                Notifications & Nudges
              </ThemedText>
              <ThemedText type="small" secondary>
                Reminders, intensity, daily check-ins
              </ThemedText>
            </View>
            <Feather name="chevron-right" size={20} color={theme.textSecondary} />
          </Pressable>
          <View style={[styles.menuDivider, { backgroundColor: theme.border }]} />
          <Pressable
            onPress={handleConnectorSettings}
            style={({ pressed }) => [
              styles.menuItemInGroup,
              { opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <View style={[styles.menuIcon, { backgroundColor: LaneColors.soon.primary }]}>
              <Feather name="message-circle" size={20} color="#FFFFFF" />
            </View>
            <View style={styles.menuContent}>
              <ThemedText type="body" style={{ fontWeight: "500" }}>
                AI Chat Connector
              </ThemedText>
              <ThemedText type="small" secondary>
                Manage tasks from Claude & AI chats
              </ThemedText>
            </View>
            <Feather name="chevron-right" size={20} color={theme.textSecondary} />
          </Pressable>
          <View style={[styles.menuDivider, { backgroundColor: theme.border }]} />
          <Pressable
            onPress={handleLaneTimings}
            style={({ pressed }) => [
              styles.menuItemInGroup,
              { opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <View style={[styles.menuIcon, { backgroundColor: LaneColors.later.primary }]}>
              <Feather name="sliders" size={20} color="#FFFFFF" />
            </View>
            <View style={styles.menuContent}>
              <ThemedText type="body" style={{ fontWeight: "500" }}>
                Lane Timings
              </ThemedText>
              <ThemedText type="small" secondary>
                {settings.laneTimings.now === "same_day" ? "Same Day" : "24 Hours"} / {settings.laneTimings.soon === "2_3_days" ? "2-3 Days" : "End of Week"}
              </ThemedText>
            </View>
            <Feather name="chevron-right" size={20} color={theme.textSecondary} />
          </Pressable>
          <View style={[styles.menuDivider, { backgroundColor: theme.border }]} />
          <Pressable
            onPress={handleModeSettings}
            style={({ pressed }) => [
              styles.menuItemInGroup,
              { opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <View style={[styles.menuIcon, { backgroundColor: LaneColors.park.primary }]}>
              <Feather name={settings.mode === "solo" ? "user" : "users"} size={20} color="#FFFFFF" />
            </View>
            <View style={styles.menuContent}>
              <ThemedText type="body" style={{ fontWeight: "500" }}>
                Mode
              </ThemedText>
              <ThemedText type="small" secondary>
                {settings.mode === "solo" ? "Solo" : "Team"}
              </ThemedText>
            </View>
            <Feather name="chevron-right" size={20} color={theme.textSecondary} />
          </Pressable>
          {user?.email ? (
            <>
              <View style={[styles.menuDivider, { backgroundColor: theme.border }]} />
              <Pressable
                onPress={handleChangePassword}
                style={({ pressed }) => [
                  styles.menuItemInGroup,
                  { opacity: pressed ? 0.7 : 1 },
                ]}
              >
                <View style={[styles.menuIcon, { backgroundColor: LaneColors.later.primary }]}>
                  <Feather name="lock" size={20} color="#FFFFFF" />
                </View>
                <View style={styles.menuContent}>
                  <ThemedText type="body" style={{ fontWeight: "500" }}>
                    Change Password
                  </ThemedText>
                  <ThemedText type="small" secondary>
                    Update your password
                  </ThemedText>
                </View>
                <Feather name="chevron-right" size={20} color={theme.textSecondary} />
              </Pressable>
            </>
          ) : null}
          <View style={[styles.menuDivider, { backgroundColor: theme.border }]} />
          <Pressable
            onPress={handleSupport}
            style={({ pressed }) => [
              styles.menuItemInGroup,
              { opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <View style={[styles.menuIcon, { backgroundColor: LaneColors.soon.primary }]}>
              <Feather name="mail" size={20} color="#FFFFFF" />
            </View>
            <View style={styles.menuContent}>
              <ThemedText type="body" style={{ fontWeight: "500" }}>
                Support
              </ThemedText>
              <ThemedText type="small" secondary>
                Get help or send feedback
              </ThemedText>
            </View>
            <Feather name="chevron-right" size={20} color={theme.textSecondary} />
          </Pressable>
          <View style={[styles.menuDivider, { backgroundColor: theme.border }]} />
          <Pressable
            onPress={handlePrivacyPolicy}
            style={({ pressed }) => [
              styles.menuItemInGroup,
              { opacity: pressed ? 0.7 : 1 },
            ]}
          >
            <View style={[styles.menuIcon, { backgroundColor: LaneColors.later.primary }]}>
              <Feather name="shield" size={20} color="#FFFFFF" />
            </View>
            <View style={styles.menuContent}>
              <ThemedText type="body" style={{ fontWeight: "500" }}>
                Privacy Policy
              </ThemedText>
              <ThemedText type="small" secondary>
                How we protect your data
              </ThemedText>
            </View>
            <Feather name="external-link" size={20} color={theme.textSecondary} />
          </Pressable>
        </View>
      </Animated.View>

      <Animated.View entering={FadeInUp.delay(700).duration(400)}>
        <View style={[styles.accountSection, { backgroundColor: theme.backgroundSecondary }]}>
          {user?.email ? (
            <View style={styles.accountInfo}>
              <Feather name="user" size={16} color={theme.textSecondary} />
              <ThemedText type="small" secondary>{user.email}</ThemedText>
            </View>
          ) : null}
          <View style={styles.accountButtons}>
            <Pressable
              style={[styles.logoutButton, { backgroundColor: LaneColors.now.primary + "15" }]}
              onPress={handleLogout}
            >
              <Feather name="log-out" size={18} color={LaneColors.now.primary} />
              <ThemedText style={[styles.logoutText, { color: LaneColors.now.primary }]}>
                Sign Out
              </ThemedText>
            </Pressable>
            <Pressable
              style={[styles.logoutButton, { backgroundColor: theme.textSecondary + "15" }]}
              onPress={handleExportData}
              disabled={isExporting}
              testID="button-export-my-data"
            >
              <Feather name="download" size={18} color={theme.textSecondary} />
              <ThemedText style={[styles.logoutText, { color: theme.textSecondary }]}>
                {isExporting ? "Preparing..." : "Download My Data"}
              </ThemedText>
            </Pressable>
            <Pressable
              style={[styles.deleteAccountButton, { backgroundColor: "rgba(255,59,48,0.1)" }]}
              onPress={handleDeleteAccount}
            >
              <Feather name="trash-2" size={16} color="#FF3B30" />
              <ThemedText style={[styles.deleteAccountText, { color: "#FF3B30" }]}>
                Delete Account
              </ThemedText>
            </Pressable>
          </View>
        </View>
      </Animated.View>

      <Modal
        visible={showDeleteModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowDeleteModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: theme.backgroundDefault }]}>
            <View style={styles.modalHeader}>
              <View style={[styles.modalIcon, { backgroundColor: "rgba(255,59,48,0.1)" }]}>
                <Feather name="alert-triangle" size={24} color="#FF3B30" />
              </View>
              <ThemedText type="h3" style={styles.modalTitle}>Delete Account</ThemedText>
            </View>
            
            <ThemedText type="body" secondary style={styles.modalMessage}>
              This action cannot be undone. All your tasks, progress, and data will be permanently deleted.
            </ThemedText>
            
            <ThemedText type="small" secondary style={styles.passwordLabel}>
              Enter your password to confirm:
            </ThemedText>
            
            <TextInput
              style={[
                styles.passwordInput,
                { 
                  backgroundColor: isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.05)",
                  color: theme.text,
                  borderColor: deleteError ? "#FF3B30" : "transparent",
                },
              ]}
              placeholder="Password"
              placeholderTextColor={theme.textSecondary}
              secureTextEntry
              value={deletePassword}
              onChangeText={(text) => {
                setDeletePassword(text);
                setDeleteError("");
              }}
              editable={!isDeleting}
              autoCapitalize="none"
            />
            
            {deleteError ? (
              <ThemedText type="small" style={styles.errorText}>{deleteError}</ThemedText>
            ) : null}
            
            <View style={styles.modalButtons}>
              <Pressable
                style={[styles.modalButton, styles.cancelButton, { backgroundColor: isDark ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.05)" }]}
                onPress={() => setShowDeleteModal(false)}
                disabled={isDeleting}
              >
                <ThemedText type="body" style={{ fontWeight: "600" }}>Cancel</ThemedText>
              </Pressable>
              
              <Pressable
                style={[styles.modalButton, styles.deleteButton, { backgroundColor: "#FF3B30" }]}
                onPress={confirmDeleteAccount}
                disabled={isDeleting}
              >
                {isDeleting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <ThemedText type="body" style={{ fontWeight: "600", color: "#FFFFFF" }}>
                    Delete
                  </ThemedText>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </KeyboardAwareScrollViewCompat>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.lg,
  },
  levelCard: {
    gap: Spacing.md,
  },
  levelHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
  },
  levelBadge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  levelInfo: {
    flex: 1,
  },
  progressContainer: {
    gap: Spacing.xs,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 4,
  },
  progressText: {
    textAlign: "center",
  },
  sectionTitle: {
    marginBottom: Spacing.sm,
  },
  statsGrid: {
    flexDirection: "row",
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
  },
  statBox: {
    flex: 1,
    alignItems: "center",
  },
  statNumber: {
    fontSize: 36,
    lineHeight: 40,
  },
  statDividerV: {
    width: 1,
    alignSelf: "stretch",
    marginHorizontal: Spacing.md,
  },
  achievementsCard: {
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    alignItems: "center",
    gap: Spacing.sm,
  },
  achievementsHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  achievementsCount: {
    fontSize: 24,
  },
  achievementsList: {
    flexDirection: "row",
    gap: Spacing.sm,
  },
  achievementItem: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "rgba(255,59,48,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  achievementLocked: {
    opacity: 0.4,
  },
  achievementsHint: {
    textAlign: "center",
  },
  themeSelector: {
    flexDirection: "row",
    borderRadius: BorderRadius.md,
    padding: Spacing.xs,
    gap: Spacing.xs,
  },
  themeOption: {
    flex: 1,
    flexDirection: "column",
    alignItems: "center",
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.sm,
    gap: Spacing.xs,
  },
  themeLabel: {
    fontSize: 12,
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
  },
  menuItemInGroup: {
    flexDirection: "row",
    alignItems: "center",
    padding: Spacing.md,
  },
  menuGroup: {
    borderRadius: BorderRadius.md,
    overflow: "hidden",
  },
  menuIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    marginRight: Spacing.sm,
  },
  menuContent: {
    flex: 1,
  },
  menuDivider: {
    height: 1,
    marginLeft: 56,
  },
  accountSection: {
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    gap: Spacing.md,
    alignItems: "center",
  },
  accountInfo: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  logoutButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.sm,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl,
    borderRadius: BorderRadius.md,
  },
  logoutText: {
    fontWeight: "600",
    fontSize: 16,
  },
  accountButtons: {
    flexDirection: "row",
    gap: Spacing.sm,
    flexWrap: "wrap",
    justifyContent: "center",
  },
  deleteAccountButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.xs,
    paddingVertical: Spacing.sm,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.md,
  },
  deleteAccountText: {
    fontWeight: "500",
    fontSize: 14,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: Spacing.lg,
  },
  modalContent: {
    width: "100%",
    maxWidth: 340,
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  modalHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
  },
  modalIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  modalTitle: {
    flex: 1,
  },
  modalMessage: {
    lineHeight: 22,
  },
  passwordLabel: {
    marginTop: Spacing.xs,
  },
  passwordInput: {
    height: 48,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.md,
    fontSize: 16,
    borderWidth: 1,
  },
  errorText: {
    color: "#FF3B30",
  },
  modalButtons: {
    flexDirection: "row",
    gap: Spacing.sm,
    marginTop: Spacing.sm,
  },
  modalButton: {
    flex: 1,
    height: 48,
    borderRadius: BorderRadius.md,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelButton: {},
  deleteButton: {},
  proCard: {
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  proCardContent: {
    flexDirection: "row",
    alignItems: "center",
  },
  proIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
    marginRight: Spacing.md,
  },
  proTextContainer: {
    flex: 1,
  },
  proTitle: {
    color: "#FFFFFF",
  },
  proSubtitle: {
    color: "rgba(255,255,255,0.8)",
  },
  proActiveCard: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  proBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    marginRight: Spacing.md,
  },
  proActiveContent: {
    flex: 1,
  },
});
