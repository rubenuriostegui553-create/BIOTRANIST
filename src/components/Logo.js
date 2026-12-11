// Componente visual del logo de BioTransit.
// Usa una imagen local (asset) y permite ajustar tamaño por props.

import React from 'react';
import { Image, StyleSheet } from 'react-native';

export default function Logo({ width = 250, height = 250, style }) {
  return (
    <Image
      source={require('../../assets/images/Logo.png')} // Ruta de la imagen del logo
      style={[styles.logo, { width, height }, style]} // Tamaño configurable + estilos externos
      resizeMode="contain" // Mantiene proporción sin recortar
    />
  );
}

// Estilos base del logo.
const styles = StyleSheet.create({
  logo: {
    marginBottom: 20,
  },
});
