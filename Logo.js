import React from "react";
import { Image } from "react-native";

// Proporción del logo (493 x 550)
const ASPECT = 550 / 493;

export default function Logo({ width = 100, style }) {
  return (
    <Image
      source={require("./IMG/Logo.png")}
      style={[{ width, height: width * ASPECT }, style]}
      resizeMode="contain"
      accessibilityLabel="BioTransit"
    />
  );
}