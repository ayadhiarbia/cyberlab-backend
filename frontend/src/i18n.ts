import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import fr from './locales/fr.json';

const storedLanguage = localStorage.getItem('krypton-language');
const initialLanguage = storedLanguage === 'en' || storedLanguage === 'fr' ? storedLanguage : 'fr';

void i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      fr: { translation: fr },
    },
    lng: initialLanguage,
    fallbackLng: 'fr',
    interpolation: { escapeValue: false },
    returnNull: false,
  });

i18n.on('languageChanged', (language) => {
  if (language === 'en' || language === 'fr') {
    localStorage.setItem('krypton-language', language);
  }
});

export default i18n;
