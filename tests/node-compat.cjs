// Node.js compatibility setup for crypto operations
// Polyfill crypto.getRandomValues and crypto.subtle

const crypto = require('crypto')

// Add getRandomValues to global crypto if missing
if (!crypto.getRandomValues) {
  crypto.getRandomValues = function(array) {
    for (let i = 0; i < array.length; i++) {
      array[i] = Math.floor(Math.random() * 256)
    }
    return array
  }
}

// Check if crypto.webcrypto exists (Node 20+)
if (typeof crypto.webcrypto !== 'undefined') {
  global.crypto = crypto.webcrypto
} else {
  // Create minimal subtle implementation
  global.crypto = {
    subtle: {
      importKey: (format, key, algorithm, extractable, keyUsages) => {
        // For ECDH/ECDSA keys, we need to handle both JWK and buffer
        if (format === 'jwk' && key.privateKeyJwk) {
          // Convert JWK private key to raw format for Node
          const privateKeyBytes = Buffer.from(
            JSON.stringify(key.privateKeyJwk).replace(/,/g, '').replace(/\s/g, ''),
            'hex'
          )
          return crypto.createPrivateKey(privateKeyBytes)
        } else if (format === 'jwk' && key.publicKeyJwk) {
          const publicKeyBytes = Buffer.from(
            JSON.stringify(key.publicKeyJwk).replace(/,/g, '').replace(/\s/g, ''),
            'hex'
          )
          return crypto.createPublicKey(publicKeyBytes)
        }
        return Promise.reject('Unsupported key format')
      },
      getRandomValues: (array) => crypto.getRandomValues(array),
      deriveBits: async (algorithm, baseKey, length) => {
        if (algorithm.name === 'ECDH') {
          const publicKey = algorithm.public
          const privateKey = baseKey.privateKey

          // Use Node's crypto to perform ECDH
          const sharedSecret = crypto.diffieHellman({
            privateKey: privateKey,
            publicKey: publicKey
          }).toBuffer()

          // Return first 'length' bits
          const bits = Math.floor(length / 8)
          return sharedSecret.slice(0, bits)
        }
        throw new Error('Unsupported algorithm')
      },
      deriveKey: async (algorithm, baseKey, derivedKeyType, extractable, keyUsages) => {
        const derivedBits = await this.deriveBits(algorithm, baseKey, 256)

        // Create a mock CryptoKey object
        return {
          algorithm: derivedKeyType,
          extractable: extractable,
          type: 'secret',
          usages: keyUsages,
          raw: derivedBits
        }
      },
      sign: async (algorithm, key, data) => {
        if (algorithm.name === 'ECDSA') {
          const sign = crypto.createSign(algorithm.hash)
          sign.update(data)
          const signature = sign.sign(key.privateKey)
          return signature
        }
        throw new Error('Unsupported algorithm')
      },
      verify: async (algorithm, key, signature, data) => {
        if (algorithm.name === 'ECDSA') {
          const verify = crypto.createVerify(algorithm.hash)
          verify.update(data)
          return verify.verify(key, signature)
        }
        throw new Error('Unsupported algorithm')
      },
      digest: async (algorithm, data) => {
        const hash = crypto.createHash(algorithm.hash)
        hash.update(data)
        return hash.digest()
      }
    }
  }
}

// Export crypto for global use
if (typeof global !== 'undefined') {
  global.crypto = global.crypto || crypto
}

console.log('[NodeCompat] Crypto compatibility layer initialized')
