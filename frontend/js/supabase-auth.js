// Supabase Auth Client for Google (Gmail) Sign-In
const SUPABASE_URL = "https://fvyjojogotyjipdqeosd.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_rxLOKtcao0j5sr8Yl7gV6w_xpV9t8p4";

let supabaseClient = null;
if (window.supabase && typeof window.supabase.createClient === "function") {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
}

async function startGoogleLogin(role) {
    if (!supabaseClient) {
        throw new Error("Supabase Auth library failed to load. Check your internet connection.");
    }

    sessionStorage.setItem("pending_oauth_role", role);
    const redirectUrl = `${window.location.origin}/login-form.html?role=${encodeURIComponent(role)}`;

    const { error } = await supabaseClient.auth.signInWithOAuth({
        provider: "google",
        options: {
            redirectTo: redirectUrl,
            queryParams: {
                prompt: "select_account",
            },
        },
    });

    if (error) {
        throw new Error(error.message);
    }
}
