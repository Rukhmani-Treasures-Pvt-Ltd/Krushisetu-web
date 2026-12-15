// Text for Explore when a search finds nothing (Algorithm 8): what is shown instead, and the requirement button.

const en = {
  anyTitle: (q) => `No listing has all of “${q}”`,
  anyText: 'Showing listings that match some of your words.',
  noneTitle: (q) => `Nobody is selling “${q}” right now`,
  relatedText: (names) => `Showing other ${names} near you instead.`,
  requirementText: 'Post a requirement and farmers who grow it can send you offers.',
  postRequirement: 'Post a requirement',
}

const hi = {
  anyTitle: (q) => `किसी लिस्टिंग में पूरा “${q}” नहीं मिला`,
  anyText: 'आपके कुछ शब्दों से मिलती लिस्टिंग दिखाई जा रही हैं।',
  noneTitle: (q) => `अभी कोई “${q}” नहीं बेच रहा`,
  relatedText: (names) => `इसके बजाय आपके पास की दूसरी ${names} दिखाई जा रही हैं।`,
  requirementText: 'ज़रूरत पोस्ट करें, इसे उगाने वाले किसान आपको ऑफ़र भेज सकते हैं।',
  postRequirement: 'ज़रूरत पोस्ट करें',
}

const mr = {
  anyTitle: (q) => `कोणत्याही लिस्टिंगमध्ये पूर्ण “${q}” सापडले नाही`,
  anyText: 'तुमच्या काही शब्दांशी जुळणाऱ्या लिस्टिंग दाखवत आहोत.',
  noneTitle: (q) => `सध्या कोणीही “${q}” विकत नाही`,
  relatedText: (names) => `त्याऐवजी तुमच्या जवळच्या इतर ${names} दाखवत आहोत.`,
  requirementText: 'गरज पोस्ट करा, ते पिकवणारे शेतकरी तुम्हाला ऑफर पाठवू शकतात.',
  postRequirement: 'गरज पोस्ट करा',
}

export const nothingText = { en, hi, mr }
