import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { Alert } from '@/lib/dialog';
import { Button, Card, Chip, Field, Screen, Segmented, T } from '@/components/ui';
import { useData } from '@/lib/DataContext';
import { supabase } from '@/lib/supabase';
import { colors, familyColors } from '@/lib/theme';

/** Live mode only: sign in with an emailed code, then start or join a carpool group. */
export default function Welcome() {
  const { signedIn, data, refresh, loading } = useData();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  // Password sign-in is for accounts made in Supabase, like the one App Store and Play reviewers use.
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState('');
  const [who, setWho] = useState<'parent' | 'kid'>('parent');
  const [kidCode, setKidCode] = useState('');
  const [busy, setBusy] = useState(false);

  const [mode, setMode] = useState<'join' | 'create'>('join');
  const [name, setName] = useState('');
  const [groupName, setGroupName] = useState('');
  const [familyName, setFamilyName] = useState('');
  const [invite, setInvite] = useState('');
  const [families, setFamilies] = useState<{ id: string; name: string }[] | null>(null);
  const [familyId, setFamilyId] = useState<string | null>(null);

  if (!supabase || (!loading && data)) return <Redirect href="/" />;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      Alert.alert('Something went wrong', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const sendCode = () =>
    run(async () => {
      const { error } = await supabase!.auth.signInWithOtp({ email: email.trim().toLowerCase() });
      if (error) throw error;
      setSent(true);
    });

  const verify = () =>
    run(async () => {
      const { error } = await supabase!.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email' });
      if (error) throw error;
    });

  const passwordSignIn = () =>
    run(async () => {
      const { error } = await supabase!.auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
      if (error) throw error;
    });

  // Kids don't need an email: the phone signs in anonymously and claims the code a parent made.
  const kidSignIn = () =>
    run(async () => {
      const { error } = await supabase!.auth.signInAnonymously();
      if (error) throw error;
      const { error: claimError } = await supabase!.rpc('claim_kid_login_code', { code: kidCode.trim() });
      if (claimError) {
        await supabase!.auth.signOut();
        throw claimError;
      }
      await refresh();
      router.replace('/');
    });

  const lookUp = () =>
    run(async () => {
      const { data: rows, error } = await supabase!.rpc('families_for_code', { code: invite.trim() });
      if (error) throw error;
      if (!rows?.length) throw new Error('No carpool found with that code. Check it and try again.');
      setFamilies(rows);
    });

  const finish = () =>
    run(async () => {
      if (!name.trim()) throw new Error('Add your name.');
      if (mode === 'create') {
        const { error } = await supabase!.rpc('create_group', {
          group_name: groupName.trim() || 'Our carpool',
          family_name: familyName.trim() || name.trim().split(' ').at(-1),
          adult_name: name.trim(),
          family_color: familyColors[0],
        });
        if (error) throw error;
      } else {
        const { error } = await supabase!.rpc('join_group', {
          code: invite.trim(),
          adult_name: name.trim(),
          existing_family_id: familyId,
          family_name: familyId ? null : familyName.trim() || name.trim().split(' ').at(-1),
          family_color: familyColors[(families?.length ?? 1) % familyColors.length],
        });
        if (error) throw error;
      }
      await refresh();
      router.replace('/');
    });

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Screen>
        <View style={{ marginTop: 30, gap: 4 }}>
          <T w="heavy" size={34} color={colors.teal}>
            Caravillage
          </T>
          <T size={16} color={colors.muted}>
            Carpools for families who share the driving.
          </T>
        </View>

        {!signedIn ? (
          <Card>
            <Segmented
              value={who}
              onChange={setWho}
              options={[
                { value: 'parent', label: 'I’m a parent' },
                { value: 'kid', label: 'I’m a kid' },
              ]}
            />
            {who === 'kid' ? (
              <>
                <T size={14} color={colors.muted}>
                  Ask your parent to open Families, tap “Set up phone” next to your name, and give you the code.
                </T>
                <Field label="Code from your parent" placeholder="AB12CD" value={kidCode} onChangeText={setKidCode} autoCapitalize="characters" />
                <Button label="See my rides" onPress={kidSignIn} busy={busy} disabled={kidCode.trim().length < 6} />
              </>
            ) : (
              <>
                <T w="heavy" size={18}>
                  Sign in
                </T>
                <Field label="Email" placeholder="you@example.com" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
                {usePassword ? (
                  <>
                    <Field label="Password" placeholder="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete="password" />
                    <Button label="Sign in" onPress={passwordSignIn} busy={busy} disabled={!email.includes('@') || !password} />
                    <Button kind="ghost" label="Email me a code instead" onPress={() => setUsePassword(false)} />
                  </>
                ) : sent ? (
                  <>
                    <T size={14} color={colors.muted}>
                      We emailed you a code. Type it here.
                    </T>
                    <Field label="Code" placeholder="123456" value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" />
                    <Button label="Sign in" onPress={verify} busy={busy} disabled={code.trim().length < 6} />
                    <Button kind="ghost" label="Send a new code" onPress={sendCode} />
                  </>
                ) : (
                  <>
                    <Button label="Email me a code" onPress={sendCode} busy={busy} disabled={!email.includes('@')} />
                    <Button kind="ghost" label="Sign in with a password" onPress={() => setUsePassword(true)} />
                  </>
                )}
              </>
            )}
          </Card>
        ) : (
          <Card>
            <T w="heavy" size={18}>
              Set up your carpool
            </T>
            <Segmented
              value={mode}
              onChange={setMode}
              options={[
                { value: 'join', label: 'I have a code' },
                { value: 'create', label: 'Start a new one' },
              ]}
            />
            <Field label="Your name" placeholder="John Walker" value={name} onChangeText={setName} />
            {mode === 'create' ? (
              <>
                <Field label="Carpool name" placeholder="Lincoln Carpool Crew" value={groupName} onChangeText={setGroupName} />
                <Field label="Family name" placeholder="Walker" value={familyName} onChangeText={setFamilyName} />
              </>
            ) : (
              <>
                <Field label="Invite code" placeholder="ABC123" value={invite} onChangeText={(v) => { setInvite(v); setFamilies(null); }} autoCapitalize="characters" />
                {!families ? (
                  <Button kind="secondary" label="Find carpool" onPress={lookUp} busy={busy} disabled={invite.trim().length < 6} />
                ) : (
                  <>
                    <T w="bold" size={14}>
                      Is your family already listed?
                    </T>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      {families.map((f) => (
                        <Chip key={f.id} label={f.name} on={familyId === f.id} onPress={() => setFamilyId(f.id)} />
                      ))}
                      <Chip label="No, add my family" on={familyId === null} onPress={() => setFamilyId(null)} />
                    </View>
                    {familyId === null ? <Field label="Family name" placeholder="Walker" value={familyName} onChangeText={setFamilyName} /> : null}
                  </>
                )}
              </>
            )}
            {mode === 'create' || families ? <Button label="Let's go" onPress={finish} busy={busy} disabled={!name.trim()} /> : null}
            <Button kind="ghost" label="Sign out" onPress={() => supabase!.auth.signOut()} />
          </Card>
        )}
      </Screen>
    </KeyboardAvoidingView>
  );
}
