import React, { useRef, useState } from 'react';
import {
  Box,
  Button,
  Flex,
  HStack,
  IconButton,
  Input,
  Text,
  VStack,
  Spinner,
} from '@chakra-ui/react';
import { FaLocationArrow, FaTimes } from 'react-icons/fa';
import { MapContainer, TileLayer, Polyline, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import './App.css';

const center = [48.8584, 2.2945];

// Component to handle map view updates
function MapController({ center, zoom }) {
  const map = useMap();
  
  React.useEffect(() => {
    if (center && zoom) {
      map.setView(center, zoom);
    }
  }, [center, zoom, map]);
  
  return null;
}

// Component to fit map to route bounds
function FitBounds({ routes, shortestIndex }) {
  const map = useMap();
  
  React.useEffect(() => {
    if (routes.length > 0 && shortestIndex !== null && routes[shortestIndex]) {
      const bounds = routes[shortestIndex].coordinates;
      if (bounds && bounds.length > 0) {
        map.fitBounds(bounds, { padding: [50, 50] });
      }
    }
  }, [routes, shortestIndex, map]);
  
  return null;
}

function App() {
  const [routes, setRoutes] = useState([]);
  const [distance, setDistance] = useState('');
  const [duration, setDuration] = useState('');
  const [shortestRouteIndex, setShortestRouteIndex] = useState(null);
  const [loading, setLoading] = useState(false);
  const [mapCenter, setMapCenter] = useState(center);
  const [mapZoom, setMapZoom] = useState(13);
  
  const [originSuggestions, setOriginSuggestions] = useState([]);
  const [destSuggestions, setDestSuggestions] = useState([]);
  const [showOriginSuggestions, setShowOriginSuggestions] = useState(false);
  const [showDestSuggestions, setShowDestSuggestions] = useState(false);
  
  const [originCoords, setOriginCoords] = useState(null);
  const [destCoords, setDestCoords] = useState(null);

  const originRef = useRef();
  const destinationRef = useRef();

  // Debounce function to limit API calls
  const debounceTimeout = useRef(null);

  // Search places using Nominatim
  const searchPlaces = async (query, type) => {
    if (!query || query.length < 3) {
      type === 'origin' ? setOriginSuggestions([]) : setDestSuggestions([]);
      return;
    }

    // Clear previous timeout
    if (debounceTimeout.current) {
      clearTimeout(debounceTimeout.current);
    }

    // Set new timeout
    debounceTimeout.current = setTimeout(async () => {
      try {
        const response = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5`,
          {
            headers: {
              'User-Agent': 'SmartTrafficManager/1.0'
            }
          }
        );
        const data = await response.json();
        
        if (type === 'origin') {
          setOriginSuggestions(data);
          setShowOriginSuggestions(true);
        } else {
          setDestSuggestions(data);
          setShowDestSuggestions(true);
        }
      } catch (error) {
        console.error('Geocoding error:', error);
      }
    }, 500); // Wait 500ms after user stops typing
  };

  const selectPlace = (place, type) => {
    if (type === 'origin') {
      if (originRef.current) originRef.current.value = place.display_name;
      setOriginCoords([parseFloat(place.lat), parseFloat(place.lon)]);
      setShowOriginSuggestions(false);
    } else {
      if (destinationRef.current) destinationRef.current.value = place.display_name;
      setDestCoords([parseFloat(place.lat), parseFloat(place.lon)]);
      setShowDestSuggestions(false);
    }
  };

  async function calculateRoute() {
    if (!originRef.current?.value || !destinationRef.current?.value) {
      alert('Please enter both origin and destination');
      return;
    }

    setLoading(true);

    try {
      let origCoords = originCoords;
      let destCoordinates = destCoords;

      // Geocode origin if not already selected
      if (!origCoords) {
        const originGeocode = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(originRef.current.value)}&limit=1`,
          {
            headers: {
              'User-Agent': 'SmartTrafficManager/1.0'
            }
          }
        );
        const originData = await originGeocode.json();
        if (originData.length === 0) {
          alert('Origin location not found. Please try a different address.');
          setLoading(false);
          return;
        }
        origCoords = [parseFloat(originData[0].lat), parseFloat(originData[0].lon)];
        setOriginCoords(origCoords);
      }

      // Geocode destination if not already selected
      if (!destCoordinates) {
        const destGeocode = await fetch(
          `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(destinationRef.current.value)}&limit=1`,
          {
            headers: {
              'User-Agent': 'SmartTrafficManager/1.0'
            }
          }
        );
        const destData = await destGeocode.json();
        if (destData.length === 0) {
          alert('Destination location not found. Please try a different address.');
          setLoading(false);
          return;
        }
        destCoordinates = [parseFloat(destData[0].lat), parseFloat(destData[0].lon)];
        setDestCoords(destCoordinates);
      }

      // Get routes using OSRM
      const routeUrl = `https://router.project-osrm.org/route/v1/driving/${origCoords[1]},${origCoords[0]};${destCoordinates[1]},${destCoordinates[0]}?alternatives=true&overview=full&geometries=geojson`;
      
      const response = await fetch(routeUrl);
      const data = await response.json();

      if (data.code !== 'Ok' || !data.routes || data.routes.length === 0) {
        alert('No route found. Please try different locations.');
        setLoading(false);
        return;
      }

      // Process routes
      const processedRoutes = data.routes.map((route) => ({
        coordinates: route.geometry.coordinates.map((coord) => 
          [coord[1], coord[0]]
        ),
        distance: route.distance,
        duration: route.duration,
      }));

      // Find shortest route
      let shortestDistance = Number.MAX_VALUE;
      let shortestIndex = 0;
      
      processedRoutes.forEach((route, index) => {
        if (route.distance < shortestDistance) {
          shortestDistance = route.distance;
          shortestIndex = index;
        }
      });

      setRoutes(processedRoutes);
      setShortestRouteIndex(shortestIndex);
      
      // Convert meters to km
      const distanceKm = (processedRoutes[shortestIndex].distance / 1000).toFixed(2);
      setDistance(`${distanceKm} km`);
      
      // Convert seconds to readable format
      const durationMin = Math.round(processedRoutes[shortestIndex].duration / 60);
      const hours = Math.floor(durationMin / 60);
      const mins = durationMin % 60;
      setDuration(hours > 0 ? `${hours}h ${mins}min` : `${mins} min`);
    } catch (error) {
      console.error('Error calculating route:', error);
      alert('Error calculating route. Please check your internet connection and try again.');
    } finally {
      setLoading(false);
    }
  }

  function clearRoute() {
    setRoutes([]);
    setDistance('');
    setDuration('');
    setShortestRouteIndex(null);
    setOriginCoords(null);
    setDestCoords(null);
    if (originRef.current) originRef.current.value = '';
    if (destinationRef.current) destinationRef.current.value = '';
    setOriginSuggestions([]);
    setDestSuggestions([]);
  }

  function resetView() {
    setMapCenter(center);
    setMapZoom(13);
  }

  return (
    <Flex
      position="relative"
      flexDirection="column"
      alignItems="center"
      h="100vh"
      w="100vw"
      bg="gray.50"
    >
      <Box position="absolute" left={0} top={0} h="100%" w="100%">
        <MapContainer
          center={center}
          zoom={13}
          style={{ width: '100%', height: '100%' }}
          zoomControl={true}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapController center={mapCenter} zoom={mapZoom} />
          {routes.length > 0 && <FitBounds routes={routes} shortestIndex={shortestRouteIndex} />}
          
          {routes.map((route, index) => (
            <Polyline
              key={index}
              positions={route.coordinates}
              pathOptions={{
                color: index === shortestRouteIndex ? '#22c55e' : '#ef4444',
                weight: 6,
                opacity: 0.75,
              }}
            />
          ))}
        </MapContainer>
      </Box>
      
      <Box
        p={4}
        borderRadius="lg"
        m={4}
        bgColor="white"
        shadow="lg"
        minW={{ base: '90%', md: 'container.md' }}
        maxW="container.lg"
        zIndex="1000"
        position="relative"
      >
        <VStack spacing={3} align="stretch">
          <HStack spacing={2} justifyContent="space-between" alignItems="flex-start">
            <VStack spacing={0} flex="1" align="stretch" position="relative">
              <Input
                type="text"
                placeholder="Origin (e.g., Paris, France)"
                ref={originRef}
                onChange={(e) => searchPlaces(e.target.value, 'origin')}
                onFocus={() => originSuggestions.length > 0 && setShowOriginSuggestions(true)}
                onBlur={() => setTimeout(() => setShowOriginSuggestions(false), 200)}
              />
              {showOriginSuggestions && originSuggestions.length > 0 && (
                <Box
                  position="absolute"
                  top="100%"
                  left={0}
                  right={0}
                  bg="white"
                  shadow="md"
                  borderRadius="md"
                  mt={1}
                  maxH="200px"
                  overflowY="auto"
                  border="1px solid"
                  borderColor="gray.200"
                  zIndex={10001}
                >
                  {originSuggestions.map((suggestion, idx) => (
                    <Box
                      key={idx}
                      p={2}
                      cursor="pointer"
                      _hover={{ bg: 'gray.100' }}
                      onClick={() => selectPlace(suggestion, 'origin')}
                    >
                      <Text fontSize="sm">{suggestion.display_name}</Text>
                    </Box>
                  ))}
                </Box>
              )}
            </VStack>
            
            <VStack spacing={0} flex="1" align="stretch" position="relative">
              <Input
                type="text"
                placeholder="Destination (e.g., London, UK)"
                ref={destinationRef}
                onChange={(e) => searchPlaces(e.target.value, 'destination')}
                onFocus={() => destSuggestions.length > 0 && setShowDestSuggestions(true)}
                onBlur={() => setTimeout(() => setShowDestSuggestions(false), 200)}
              />
              {showDestSuggestions && destSuggestions.length > 0 && (
                <Box
                  position="absolute"
                  top="100%"
                  left={0}
                  right={0}
                  bg="white"
                  shadow="md"
                  borderRadius="md"
                  mt={1}
                  maxH="200px"
                  overflowY="auto"
                  border="1px solid"
                  borderColor="gray.200"
                  zIndex={10001}
                >
                  {destSuggestions.map((suggestion, idx) => (
                    <Box
                      key={idx}
                      p={2}
                      cursor="pointer"
                      _hover={{ bg: 'gray.100' }}
                      onClick={() => selectPlace(suggestion, 'destination')}
                    >
                      <Text fontSize="sm">{suggestion.display_name}</Text>
                    </Box>
                  ))}
                </Box>
              )}
            </VStack>
            
            <Button 
              colorScheme="pink" 
              onClick={calculateRoute}
              isLoading={loading}
              loadingText="Calculating"
            >
              Calculate Route
            </Button>
            <IconButton
              aria-label="Clear route"
              icon={<FaTimes />}
              onClick={clearRoute}
              colorScheme="gray"
            />
          </HStack>
          
          {routes.length > 0 && (
            <HStack spacing={4} pt={2} borderTop="1px solid" borderColor="gray.200">
              <Text fontWeight="bold" color="green.600">Distance: {distance}</Text>
              <Text fontWeight="bold" color="blue.600">Duration: {duration}</Text>
              <Text fontSize="sm" color="gray.600">
                ({routes.length} route{routes.length > 1 ? 's' : ''} found)
              </Text>
              <IconButton
                aria-label="Center map"
                icon={<FaLocationArrow />}
                onClick={resetView}
                size="sm"
                colorScheme="teal"
                ml="auto"
              />
            </HStack>
          )}
        </VStack>
      </Box>
    </Flex>
  );
}

export default App;