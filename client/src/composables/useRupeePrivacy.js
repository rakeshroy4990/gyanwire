import { ref, watch } from 'vue';
import { displayRupee, maskRupeeText, preferHiddenRupees } from '../utils/rupeePrivacy.js';

const STORAGE = 'gyanwire.hideRupees';

function stored() {
  try {
    return preferHiddenRupees(localStorage.getItem(STORAGE));
  } catch {
    return true;
  }
}

const hidden = ref(stored());

watch(hidden, (value) => {
  try {
    localStorage.setItem(STORAGE, value ? '1' : '0');
  } catch {
    // The choice still applies until the page is closed.
  }
});

export function useRupeePrivacy() {
  function money(value) {
    return displayRupee(value, hidden.value);
  }

  function rupees(text) {
    return maskRupeeText(text, hidden.value);
  }

  function toggle() {
    hidden.value = !hidden.value;
  }

  return { hidden, money, rupees, toggle };
}
