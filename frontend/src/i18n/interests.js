// Text for the buyer's interest profile (Algorithm 5): Profile -> Settings -> "Personalised for you".
const join = (names, and) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${and} ${names.at(-1)}`)

// `rec` is the "Recommended for you" row on the buyer's home page (Algorithm 6).
// `crops` names the crops the search understands (same items as backend/listings/search.py SYNONYMS).

const en = {
  title: 'Personalised for you',
  text: 'We learn which crops you look for from your searches, opened listings, saves, unlocks and requirements. Older activity counts less each week.',
  switchLabel: 'Learn from my activity',
  offText: 'Off: nothing is recorded and what we learned was deleted.',
  yourCrops: 'Your crops',
  yourCategories: 'Your categories',
  nothingYet: 'Nothing learned yet. Search or open a few listings.',
  clear: 'Clear what was learned',
  cleared: 'Cleared.',
  loading: 'Loading…',
  error: 'Could not load your interests.',
  saveError: 'Could not save. Please try again.',
  rec: {
    title: 'Recommended for you',
    because: (names) => `Because you looked at ${join(names, 'and')}`,
    popularTitle: 'Popular near you',
    popularText: 'Fresh, well-rated listings near you.',
  },
  crops: {
    onion: 'Onion', potato: 'Potato', tomato: 'Tomato', garlic: 'Garlic', ginger: 'Ginger', chilli: 'Chilli', brinjal: 'Brinjal',
    cabbage: 'Cabbage', cauliflower: 'Cauliflower', okra: 'Okra (bhindi)', wheat: 'Wheat', rice: 'Rice', maize: 'Maize', jowar: 'Jowar',
    bajra: 'Bajra', soybean: 'Soybean', groundnut: 'Groundnut', cotton: 'Cotton', sugarcane: 'Sugarcane', turmeric: 'Turmeric',
    gram: 'Gram (chana)', tur: 'Tur (arhar)', pomegranate: 'Pomegranate', grapes: 'Grapes', banana: 'Banana', mango: 'Mango', orange: 'Orange',
  },
}

const hi = {
  title: 'आपके लिए खास',
  text: 'आपकी खोज, खोली गई लिस्टिंग, सेव, अनलॉक और ज़रूरतों से हम जानते हैं कि आप कौन-सी फसलें ढूंढते हैं। पुरानी गतिविधि हर हफ्ते कम गिनी जाती है।',
  switchLabel: 'मेरी गतिविधि से सीखें',
  offText: 'बंद: कुछ भी दर्ज नहीं होता और जो सीखा गया था वह मिटा दिया गया।',
  yourCrops: 'आपकी फसलें',
  yourCategories: 'आपकी श्रेणियां',
  nothingYet: 'अभी तक कुछ नहीं सीखा। कुछ खोजें या लिस्टिंग खोलें।',
  clear: 'सीखी गई जानकारी मिटाएं',
  cleared: 'मिटा दिया गया।',
  loading: 'लोड हो रहा है…',
  error: 'आपकी रुचियां लोड नहीं हो सकीं।',
  saveError: 'सेव नहीं हो सका। फिर से कोशिश करें।',
  rec: {
    title: 'आपके लिए सुझाव',
    because: (names) => `क्योंकि आपने ${join(names, 'और')} देखे`,
    popularTitle: 'आपके पास लोकप्रिय',
    popularText: 'आपके पास की ताज़ा और अच्छी लिस्टिंग।',
  },
  crops: {
    onion: 'प्याज़', potato: 'आलू', tomato: 'टमाटर', garlic: 'लहसुन', ginger: 'अदरक', chilli: 'मिर्च', brinjal: 'बैंगन',
    cabbage: 'पत्ता गोभी', cauliflower: 'फूलगोभी', okra: 'भिंडी', wheat: 'गेहूं', rice: 'चावल', maize: 'मक्का', jowar: 'ज्वार',
    bajra: 'बाजरा', soybean: 'सोयाबीन', groundnut: 'मूंगफली', cotton: 'कपास', sugarcane: 'गन्ना', turmeric: 'हल्दी',
    gram: 'चना', tur: 'अरहर', pomegranate: 'अनार', grapes: 'अंगूर', banana: 'केला', mango: 'आम', orange: 'संतरा',
  },
}

const mr = {
  title: 'तुमच्यासाठी खास',
  text: 'तुमचे शोध, उघडलेल्या लिस्टिंग, सेव्ह, अनलॉक आणि गरजांवरून तुम्ही कोणती पिके शोधता हे आम्ही शिकतो. जुनी हालचाल दर आठवड्याला कमी मोजली जाते.',
  switchLabel: 'माझ्या हालचालींवरून शिका',
  offText: 'बंद: काहीही नोंदवले जात नाही आणि शिकलेली माहिती हटवली.',
  yourCrops: 'तुमची पिके',
  yourCategories: 'तुमच्या श्रेणी',
  nothingYet: 'अजून काही शिकलेले नाही. काही शोधा किंवा लिस्टिंग उघडा.',
  clear: 'शिकलेली माहिती हटवा',
  cleared: 'हटवले.',
  loading: 'लोड होत आहे…',
  error: 'तुमच्या आवडी लोड होऊ शकल्या नाहीत.',
  saveError: 'सेव्ह होऊ शकले नाही. पुन्हा प्रयत्न करा.',
  rec: {
    title: 'तुमच्यासाठी सुचवलेले',
    because: (names) => `कारण तुम्ही ${join(names, 'आणि')} पाहिले`,
    popularTitle: 'तुमच्या जवळ लोकप्रिय',
    popularText: 'तुमच्या जवळच्या ताज्या आणि चांगल्या लिस्टिंग.',
  },
  crops: {
    onion: 'कांदा', potato: 'बटाटा', tomato: 'टोमॅटो', garlic: 'लसूण', ginger: 'आले', chilli: 'मिरची', brinjal: 'वांगी',
    cabbage: 'कोबी', cauliflower: 'फुलकोबी', okra: 'भेंडी', wheat: 'गहू', rice: 'तांदूळ', maize: 'मका', jowar: 'ज्वारी',
    bajra: 'बाजरी', soybean: 'सोयाबीन', groundnut: 'भुईमूग', cotton: 'कापूस', sugarcane: 'ऊस', turmeric: 'हळद',
    gram: 'हरभरा', tur: 'तूर', pomegranate: 'डाळिंब', grapes: 'द्राक्षे', banana: 'केळी', mango: 'आंबा', orange: 'संत्रा',
  },
}

export const interestText = { en, hi, mr }
