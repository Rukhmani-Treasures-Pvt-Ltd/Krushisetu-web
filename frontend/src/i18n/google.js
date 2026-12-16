// Text for Sign in with Google (lib/google.js, components/GoogleButton.jsx): the log-in page, the
// "add your mobile number" step, the sign-up form and the profile card.

const en = {
  notSetUp: 'Google sign-in is not available yet. Please log in with OTP.',
  signingIn: 'Signing in…',
  errors: {
    google_invalid: 'Google sign-in failed. Please try again.',
    google_expired: 'Google sign-in took too long. Please try again.',
    google_email_unverified: 'This Google account has no verified email address. Use another account or log in with OTP.',
    google_unavailable: 'Google sign-in is not reachable right now. Please try again or log in with OTP.',
    google_not_configured: 'Google sign-in is not available yet. Please log in with OTP.',
    google_staff: 'Staff sign in to the admin panel with their email and password.',
    google_linked: 'This Google account is already linked to another KrushiSetu account.',
    account_inactive: 'This account is blocked or inactive. Please contact support.',
    script: 'Google sign-in could not load. Check your internet connection.',
    network: 'No internet connection. Please try again.',
    server: 'Something went wrong. Please try again.',
  },
  link: {
    title: 'One more step',
    text: 'Add your mobile number once. Buyers and farmers reach each other by phone. Next time, just continue with Google.',
    account: (email) => `Google account: ${email}`,
    expired: 'Your Google sign-in has expired. Please start again.',
    startAgain: 'Back to log in',
    staffNumber: 'This number cannot be used here. Use another number.',
  },
  signup: (email) => `Signing up with Google (${email}). Your mobile number is verified.`,
  card: {
    title: 'Sign in with Google',
    linked: (email) => `Linked to ${email}. You can sign in with Google instead of an OTP.`,
    notLinked: 'Link your Google account to sign in without waiting for an OTP.',
    unlink: 'Unlink',
    unlinked: 'Google account unlinked. Log in with OTP from now on.',
    done: 'Google account linked.',
  },
}

const hi = {
  notSetUp: 'Google साइन-इन अभी उपलब्ध नहीं है। कृपया OTP से लॉग इन करें।',
  signingIn: 'साइन इन हो रहा है…',
  errors: {
    google_invalid: 'Google साइन-इन नहीं हो सका। कृपया फिर से कोशिश करें।',
    google_expired: 'Google साइन-इन में बहुत समय लगा। कृपया फिर से कोशिश करें।',
    google_email_unverified: 'इस Google खाते का ईमेल सत्यापित नहीं है। दूसरा खाता चुनें या OTP से लॉग इन करें।',
    google_unavailable: 'Google साइन-इन अभी नहीं जुड़ पा रहा। फिर से कोशिश करें या OTP से लॉग इन करें।',
    google_not_configured: 'Google साइन-इन अभी उपलब्ध नहीं है। कृपया OTP से लॉग इन करें।',
    google_staff: 'स्टाफ़ अपने ईमेल और पासवर्ड से एडमिन पैनल में साइन इन करें।',
    google_linked: 'यह Google खाता पहले से किसी दूसरे KrushiSetu खाते से जुड़ा है।',
    account_inactive: 'यह खाता ब्लॉक या निष्क्रिय है। कृपया सहायता से संपर्क करें।',
    script: 'Google साइन-इन लोड नहीं हो सका। अपना इंटरनेट कनेक्शन जांचें।',
    network: 'इंटरनेट कनेक्शन नहीं है। कृपया फिर से कोशिश करें।',
    server: 'कुछ गड़बड़ हो गई। कृपया फिर से कोशिश करें।',
  },
  link: {
    title: 'बस एक कदम और',
    text: 'अपना मोबाइल नंबर एक बार जोड़ें। खरीदार और किसान फ़ोन से संपर्क करते हैं। अगली बार बस Google से जारी रखें।',
    account: (email) => `Google खाता: ${email}`,
    expired: 'आपका Google साइन-इन समाप्त हो गया। कृपया फिर से शुरू करें।',
    startAgain: 'लॉग इन पर वापस जाएं',
    staffNumber: 'यह नंबर यहां इस्तेमाल नहीं हो सकता। दूसरा नंबर डालें।',
  },
  signup: (email) => `Google (${email}) से साइन अप हो रहा है। आपका मोबाइल नंबर सत्यापित है।`,
  card: {
    title: 'Google से साइन इन',
    linked: (email) => `${email} से जुड़ा है। आप OTP की जगह Google से साइन इन कर सकते हैं।`,
    notLinked: 'OTP का इंतज़ार किए बिना साइन इन करने के लिए अपना Google खाता जोड़ें।',
    unlink: 'हटाएं',
    unlinked: 'Google खाता हटा दिया गया। अब OTP से लॉग इन करें।',
    done: 'Google खाता जुड़ गया।',
  },
}

const mr = {
  notSetUp: 'Google साइन-इन अजून उपलब्ध नाही. कृपया OTP ने लॉग इन करा.',
  signingIn: 'साइन इन होत आहे…',
  errors: {
    google_invalid: 'Google साइन-इन झाले नाही. कृपया पुन्हा प्रयत्न करा.',
    google_expired: 'Google साइन-इनला खूप वेळ लागला. कृपया पुन्हा प्रयत्न करा.',
    google_email_unverified: 'या Google खात्याचा ईमेल सत्यापित नाही. दुसरे खाते निवडा किंवा OTP ने लॉग इन करा.',
    google_unavailable: 'Google साइन-इन आत्ता जोडता येत नाही. पुन्हा प्रयत्न करा किंवा OTP ने लॉग इन करा.',
    google_not_configured: 'Google साइन-इन अजून उपलब्ध नाही. कृपया OTP ने लॉग इन करा.',
    google_staff: 'स्टाफने आपल्या ईमेल आणि पासवर्डने ॲडमिन पॅनेलमध्ये साइन इन करावे.',
    google_linked: 'हे Google खाते आधीच दुसऱ्या KrushiSetu खात्याशी जोडलेले आहे.',
    account_inactive: 'हे खाते ब्लॉक किंवा निष्क्रिय आहे. कृपया मदत केंद्राशी संपर्क साधा.',
    script: 'Google साइन-इन लोड झाले नाही. आपले इंटरनेट कनेक्शन तपासा.',
    network: 'इंटरनेट कनेक्शन नाही. कृपया पुन्हा प्रयत्न करा.',
    server: 'काहीतरी चुकले. कृपया पुन्हा प्रयत्न करा.',
  },
  link: {
    title: 'फक्त एक पायरी बाकी',
    text: 'आपला मोबाइल नंबर एकदा जोडा. खरेदीदार आणि शेतकरी फोनवर संपर्क करतात. पुढच्या वेळी फक्त Google ने पुढे चला.',
    account: (email) => `Google खाते: ${email}`,
    expired: 'आपले Google साइन-इन संपले. कृपया पुन्हा सुरू करा.',
    startAgain: 'लॉग इनवर परत जा',
    staffNumber: 'हा नंबर येथे वापरता येत नाही. दुसरा नंबर टाका.',
  },
  signup: (email) => `Google (${email}) ने साइन अप होत आहे. आपला मोबाइल नंबर सत्यापित आहे.`,
  card: {
    title: 'Google ने साइन इन',
    linked: (email) => `${email} शी जोडलेले. आपण OTP ऐवजी Google ने साइन इन करू शकता.`,
    notLinked: 'OTP ची वाट न पाहता साइन इन करण्यासाठी आपले Google खाते जोडा.',
    unlink: 'काढा',
    unlinked: 'Google खाते काढले. आता OTP ने लॉग इन करा.',
    done: 'Google खाते जोडले.',
  },
}

export const googleText = { en, hi, mr }
