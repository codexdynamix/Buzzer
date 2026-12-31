
import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/use-toast";
import { getChatFontSize, isChatFontSize, saveChatFontSize, type ChatFontSize } from '@/lib/chatPreferences';

const ChatSettings: React.FC = () => {
  const [fontSize, setFontSize] = useState<ChatFontSize>(() => getChatFontSize());

  const handleFontSizeChange = (value: string) => {
    if (isChatFontSize(value)) setFontSize(value);
  };

  const handleSave = () => {
    try {
      saveChatFontSize(fontSize);
      toast({
        title: "Settings saved",
        description: "Your chat font size preference has been updated",
      });
    } catch (error) {
      toast({
        title: "Could not save chat settings",
        description: error instanceof Error ? error.message : "Please try again.",
        variant: "destructive",
      });
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Chat Settings</CardTitle>
        <CardDescription>Customize your chat experience</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-2">
          <Label htmlFor="font-size">Font Size</Label>
          <Select value={fontSize} onValueChange={handleFontSizeChange}>
            <SelectTrigger id="font-size" className="w-full">
              <SelectValue placeholder="Select font size" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="small">Small</SelectItem>
              <SelectItem value="medium">Medium</SelectItem>
              <SelectItem value="large">Large</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Button onClick={handleSave}>Save Settings</Button>
      </CardContent>
    </Card>
  );
};

export default ChatSettings;
