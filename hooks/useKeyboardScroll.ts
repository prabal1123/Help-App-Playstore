import { useEffect, useRef, useState } from "react";
import { Keyboard, type LayoutChangeEvent, type ScrollView } from "react-native";

export function useKeyboardScroll() {
  const scrollRef = useRef<ScrollView>(null);
  const inputY = useRef(0);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", (e) => setKeyboardHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener("keyboardDidHide", () => setKeyboardHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    if (keyboardHeight === 0) return;
    const timer = setTimeout(() => {
      scrollRef.current?.scrollTo({ y: Math.max(inputY.current - 80, 0), animated: true });
    }, 100);
    return () => clearTimeout(timer);
  }, [keyboardHeight]);

  const onInputLayout = (e: LayoutChangeEvent) => {
    inputY.current = e.nativeEvent.layout.y;
  };

  return { scrollRef, keyboardHeight, onInputLayout };
}
