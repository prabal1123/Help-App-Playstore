
import 'react-native-get-random-values'
import 'react-native-url-polyfill/auto'
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native'
import { Stack, useRouter, useSegments } from 'expo-router'
import { StatusBar } from 'expo-status-bar'
import 'react-native-reanimated'
import { useColorScheme } from '@/hooks/use-color-scheme'
import { useEffect, useState, useRef } from 'react'
import { supabase } from '../supabase/supabase'
import { SafeAreaProvider } from 'react-native-safe-area-context'

export default function RootLayout() {
  const colorScheme = useColorScheme()
  const [session, setSession] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const router = useRouter()
  const segments = useSegments()

  const hasRedirected = useRef(false)

  // 🔐 Session listener
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') {
        hasRedirected.current = false
        setSession(session)
      }
    })

    return () => {
      listener.subscription.unsubscribe()
    }
  }, [])

  // 🚦 Routing Logic (FIXED)
  useEffect(() => {
    if (loading) return
    if (hasRedirected.current) return

    const inAuthGroup = segments[0] === 'auth'

    // ❌ Not logged in → allow all auth screens, otherwise start at the explainer
    if (!session) {
      if (!inAuthGroup) {
        hasRedirected.current = true
        router.replace('/auth/how-it-works' as any)
      }
      return
    }

    // ✅ Logged in: do NOT bounce people out of auth screens here.
    // Where a signed-in person must be (profile, QR, connection) is decided by
    // resolveNextRoute() in lib/authGate.ts, enforced by (tabs)/_layout.tsx and
    // by the login handlers. One decision-maker means no redirect loops.

  }, [session, loading])

  if (loading) return null

  return (
    <SafeAreaProvider>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        
        <Stack screenOptions={{ headerShown: false }}>
          
          {/* MAIN APP */}
          <Stack.Screen name="(tabs)" />

          {/* AUTH FLOW */}
          <Stack.Screen name="auth/get-started" />
          <Stack.Screen name="auth/email" />
          <Stack.Screen name="auth/callback" />
          <Stack.Screen name="auth/otp" />
          <Stack.Screen name="auth/phone" />
          <Stack.Screen name="auth/whatsapp-otp" />

          {/* GUARDIAN FLOW */}
          <Stack.Screen name="auth/guardian-invite" />
          <Stack.Screen name="auth/guardian-requests" />
          <Stack.Screen name="auth/guardian-success" />

          {/* QR SCANNER */}
          <Stack.Screen name="auth/scan-qr" />

          {/* PROFILE */}
         

        </Stack>

        <StatusBar style="auto" />
      </ThemeProvider>
    </SafeAreaProvider>
  )
}